#!/usr/bin/env python3
"""Crawl NetEase Smart articles into the daily_report SQLite table.

Supports JSONP incremental crawling and Playwright browser crawling that clicks
"加载更多" until NetEase shows "已经到最后啦".
"""

from __future__ import annotations

import argparse
import gzip
import html
import json
import re
import sqlite3
import sys
import time
import zlib
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen

from daily_report_utils import build_report_code, default_db_path, html_to_markdown, project_root


BASE_URL = "https://tech.163.com"
SMART_URL = f"{BASE_URL}/smart/"
HOT_LIST_URL = "https://tech.163.com/special/00097UHL/smart_datalist{suffix}.js?callback=data_callback"
SOURCE_SITE = "网易智能"
INVALID_AUTHOR_NAMES = {SOURCE_SITE, "网易科技", "网易新闻", "网易", "网易智能频道"}
DEFAULT_TIMEOUT_SECONDS = 20
DEFAULT_SLEEP_SECONDS = 0.8
DEFAULT_BROWSER_WAIT_MS = 1200
DEFAULT_MAX_LOAD_MORE_CLICKS = 300
SHANGHAI_TZ = timezone(timedelta(hours=8))

# NetEase placeholder error images (both relative and absolute)
PLACEHOLDER_COVER_PATTERNS = [
    "pic3_error0106.jpg",
    "pic2_error0106.jpg",
    "error0106.jpg",
    "//static.ws.126.net/f2e/news/index2016_rmd/images/pic3_error0106.jpg",
    "//static.ws.126.net/f2e/news/index2016_rmd/images/pic2_error0106.jpg",
]


@dataclass(frozen=True)
class ArticleSeed:
    title: str
    source_url: str
    published_at: datetime
    summary: str = ""
    cover_url: str = ""
    tag_ids: str = ""
    author: str = ""


@dataclass(frozen=True)
class ArticleRecord:
    report_code: str
    report_title: str
    report_summary: str
    cover_url: str
    category_id: int
    tag_ids: str
    report_content: str
    word_count: int
    source_site: str
    source_url: str
    create_time: str


class TextExtractor(HTMLParser):
    BLOCK_TAGS = {"p", "div", "br", "h1", "h2", "h3", "h4", "h5", "li", "blockquote"}
    SKIP_TAGS = {"script", "style", "noscript", "svg"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self.SKIP_TAGS:
            self.skip_depth += 1
        if self.skip_depth == 0 and tag in self.BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in self.SKIP_TAGS and self.skip_depth:
            self.skip_depth -= 1
            return
        if self.skip_depth == 0 and tag in self.BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self.skip_depth:
            return
        text = data.strip()
        if text:
            self.parts.append(text)

    def text(self) -> str:
        value = " ".join(part.strip() for part in self.parts if part.strip())
        return re.sub(r"\s+", " ", value).strip()



def default_schema_path() -> Path:
    return project_root() / "src" / "sql" / "blog.sql"


def default_export_path() -> Path:
    return project_root() / "assets" / "data" / "daily-report.json"


def fetch_text(url: str, timeout: int = DEFAULT_TIMEOUT_SECONDS) -> str:
    request = Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "Chrome/120.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Encoding": "gzip, deflate",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": SMART_URL,
        },
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            body = response.read()
            encoding = response.headers.get("Content-Encoding", "").lower()
            if encoding == "gzip":
                body = gzip.decompress(body)
            elif encoding == "deflate":
                body = zlib.decompress(body)
            return body.decode(charset, errors="replace")
    except (HTTPError, URLError, TimeoutError) as exc:
        raise RuntimeError(f"Fetch failed: {url} ({exc})") from exc


def html_text(fragment: str) -> str:
    parser = TextExtractor()
    parser.feed(html.unescape(fragment or ""))
    return parser.text()


def meta_content(page_html: str, key: str) -> str:
    patterns = [
        rf'<meta[^>]+property=["\']{re.escape(key)}["\'][^>]+content=["\']([^"\']*)["\']',
        rf'<meta[^>]+name=["\']{re.escape(key)}["\'][^>]+content=["\']([^"\']*)["\']',
        rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']{re.escape(key)}["\']',
    ]
    for pattern in patterns:
        match = re.search(pattern, page_html, flags=re.I | re.S)
        if match:
            return html.unescape(match.group(1)).strip()
    return ""


def parse_datetime(value: str) -> datetime:
    value = value.strip()
    for fmt in ("%m/%d/%Y %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S%z"):
        try:
            parsed = datetime.strptime(value, fmt)
            if parsed.tzinfo is None:
                return parsed.replace(tzinfo=SHANGHAI_TZ)
            return parsed.astimezone(SHANGHAI_TZ)
        except ValueError:
            continue
    raise ValueError(f"Cannot parse publish time: {value}")


def hot_list_url(page: int) -> str:
    """Return NetEase Smart JSONP list URL.

    NetEase uses an unsuffixed first page and then 1-based suffixed pages:
    smart_datalist.js, smart_datalist_02.js, smart_datalist_03.js, ...
    There is no smart_datalist_01.js, so page=1 must map to _02.
    """
    if page <= 0:
        suffix = ""
    else:
        list_page_number = page + 1
        suffix = f"_{list_page_number:02d}" if list_page_number < 10 else f"_{list_page_number}"
    return HOT_LIST_URL.format(suffix=suffix)


def fetch_hot_list_page(page: int, timeout: int) -> list[dict[str, object]]:
    text = fetch_text(hot_list_url(page), timeout=timeout)
    match = re.search(r"^\s*data_callback\((?P<body>.*)\)\s*;?\s*$", text, flags=re.S)
    if not match:
        raise ValueError(f"Cannot parse hot-list JSONP page {page}")
    payload = json.loads(match.group("body"))
    if not isinstance(payload, list):
        raise ValueError(f"Unexpected hot-list payload on page {page}")
    return payload


def clean_json_text(value: object) -> str:
    if not isinstance(value, str):
        return ""
    return html.unescape(re.sub(r"\s+", " ", value)).strip()


def is_template_placeholder(value: str) -> bool:
    """Return True for front-end template placeholders such as <%=newrow.title%>."""
    return bool(re.search(r"<%[=-]?.*?%>", value or ""))


def author_from_hot_item(item: dict[str, object]) -> str:
    """Parse author/source name from NetEase list payload when available."""
    for key in ("source", "sourceName", "source_name", "label", "media", "author", "writer", "from", "origin"):
        value = clean_author_text(clean_json_text(item.get(key)))
        if value:
            return value
    return ""


def seeds_from_hot_list(items: list[dict[str, object]]) -> list[ArticleSeed]:
    seeds: list[ArticleSeed] = []
    seen: set[str] = set()
    for item in items:
        title = clean_json_text(item.get("title"))
        source_url = clean_json_text(item.get("docurl"))
        publish_time = clean_json_text(item.get("time"))
        if (
            not title
            or not source_url
            or not publish_time
            or source_url in seen
            or is_template_placeholder(title)
            or is_template_placeholder(source_url)
        ):
            continue

        seen.add(source_url)
        keywords = item.get("keywords")
        tags: list[str] = []
        author = author_from_hot_item(item)
        if isinstance(keywords, list):
            for keyword in keywords:
                if isinstance(keyword, dict):
                    keyname = clean_json_text(keyword.get("keyname"))
                    if keyname:
                        tags.append(keyname)

        cover = clean_json_text(item.get("imgurl")) or clean_json_text(item.get("add1"))
        seeds.append(
            ArticleSeed(
                title=title,
                source_url=source_url,
                published_at=parse_datetime(publish_time),
                summary=clean_json_text(item.get("desc")),
                cover_url=cover,
                tag_ids=normalize_tag_ids(",".join(dict.fromkeys(tags)), excluded=(author, SOURCE_SITE)),
                author=author,
            )
        )
    return seeds


def absolutize_url(url: str) -> str:
    """Convert protocol-relative or relative NetEase URLs into absolute URLs."""
    url = html.unescape(url or "").strip()
    if not url or is_template_placeholder(url):
        return ""
    if url.startswith("//"):
        return "https:" + url
    return urljoin(BASE_URL, url)


def split_smart_html_rows(page_html: str) -> list[str]:
    """Split https://tech.163.com/smart/ into news article row fragments."""
    row_start_pattern = re.compile(
        r'<div\b[^>]*class=["\'][^"\']*\bdata_row\b[^"\']*\bnews_article\b[^"\']*["\'][^>]*>',
        flags=re.I | re.S,
    )
    matches = list(row_start_pattern.finditer(page_html))
    rows: list[str] = []
    for index, match in enumerate(matches):
        start = match.start()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(page_html)
        rows.append(page_html[start:end])
    return rows


def parse_list_datetime(value: str, now: datetime | None = None) -> datetime:
    """Parse NetEase list time values such as 4天前/3小时前/06-18 12:00."""
    now = now or datetime.now(SHANGHAI_TZ)
    text_value = html_text(value)
    text_value = re.sub(r"\s+", "", text_value)

    relative_units = {
        "秒": "seconds",
        "分钟": "minutes",
        "分": "minutes",
        "小时": "hours",
        "时": "hours",
        "天": "days",
        "日": "days",
        "周": "weeks",
    }
    relative_match = re.match(r"(?P<num>\d+)(?P<unit>秒|分钟|分|小时|时|天|日|周)前$", text_value)
    if relative_match:
        amount = int(relative_match.group("num"))
        unit_name = relative_units[relative_match.group("unit")]
        return now - timedelta(**{unit_name: amount})

    if text_value.startswith("昨天"):
        tail = text_value.replace("昨天", "", 1)
        base = now - timedelta(days=1)
        if re.match(r"^\d{1,2}:\d{2}$", tail):
            hour, minute = [int(part) for part in tail.split(":")]
            return base.replace(hour=hour, minute=minute, second=0, microsecond=0)
        return base

    if text_value.startswith("前天"):
        tail = text_value.replace("前天", "", 1)
        base = now - timedelta(days=2)
        if re.match(r"^\d{1,2}:\d{2}$", tail):
            hour, minute = [int(part) for part in tail.split(":")]
            return base.replace(hour=hour, minute=minute, second=0, microsecond=0)
        return base

    for fmt in ("%Y-%m-%d%H:%M:%S", "%Y-%m-%d%H:%M", "%Y-%m-%d", "%m-%d%H:%M", "%m-%d"):
        try:
            parsed = datetime.strptime(text_value, fmt)
            if fmt.startswith("%m"):
                parsed = parsed.replace(year=now.year)
            return parsed.replace(tzinfo=SHANGHAI_TZ)
        except ValueError:
            continue

    # The detail page usually contains the exact publish time. Use now only as a seed fallback.
    return now


def extract_first_anchor(fragment: str, pattern: str) -> tuple[str, str]:
    match = re.search(pattern, fragment, flags=re.I | re.S)
    if not match:
        return "", ""
    return html_text(match.group("text")), absolutize_url(match.group("href"))


def parse_html_row_keywords(row_html: str, excluded: tuple[str, ...] = ()) -> str:
    keywords_match = re.search(
        r'<div\b[^>]*class=["\'][^"\']*\bkeywords\b[^"\']*["\'][^>]*>(?P<body>.*?)</div>',
        row_html,
        flags=re.I | re.S,
    )
    if not keywords_match:
        return ""
    tags: list[str] = []
    for match in re.finditer(r"<a\b[^>]*>(?P<tag>.*?)</a>", keywords_match.group("body"), flags=re.I | re.S):
        tag = html_text(match.group("tag"))
        if tag:
            tags.append(tag)
    return normalize_tag_ids(",".join(dict.fromkeys(tags)), excluded=excluded)


def parse_html_row_author(row_html: str) -> str:
    news_tag_match = re.search(
        r'<div\b[^>]*class=["\'][^"\']*\bnews_tag\b[^"\']*["\'][^>]*>(?P<body>.*?)'
        r'(?:<div\b[^>]*class=["\'][^"\']*\bshare-join\b|</div>\s*</div>)',
        row_html,
        flags=re.I | re.S,
    )
    search_area = news_tag_match.group("body") if news_tag_match else row_html
    value = parse_first_link_class_author(search_area)
    if value:
        return value

    # Fallback for rows whose source is rendered without class="link".
    barlink_match = re.search(
        r'<strong\b[^>]*class=["\'][^"\']*\bbarlink\b[^"\']*["\'][^>]*>(?P<body>.*?)</strong>',
        row_html,
        flags=re.I | re.S,
    )
    if barlink_match:
        value = clean_author_text(barlink_match.group("body"))
        if value:
            return value
    return ""


def seeds_from_smart_html(page_html: str) -> list[ArticleSeed]:
    """Parse article seeds from https://tech.163.com/smart/ list HTML."""
    seeds: list[ArticleSeed] = []
    seen: set[str] = set()
    now = datetime.now(SHANGHAI_TZ)

    for row_html in split_smart_html_rows(page_html):
        title, source_url = extract_first_anchor(
            row_html,
            r'<h3\b[^>]*>\s*<a\b[^>]*href=["\'](?P<href>[^"\']+)["\'][^>]*>(?P<text>.*?)</a>\s*</h3>',
        )
        if not title or not source_url:
            title, source_url = extract_first_anchor(
                row_html,
                r'<a\b[^>]*href=["\'](?P<href>https?://(?:www\.)?163\.com/[^"\']+)["\'][^>]*>(?P<text>[^<]{2,120})</a>',
            )
        if (
            not title
            or not source_url
            or source_url in seen
            or is_template_placeholder(title)
            or is_template_placeholder(source_url)
        ):
            continue

        # First, try to extract cover from ne-state attribute (pic parameter)
        cover_url = ""
        ne_state_match = re.search(
            r'ne-state=["\'][^"\']*pic:(?P<pic>https?://[^"\']+?)(?:[&;]|["\'])',
            row_html,
            flags=re.I | re.S,
        )
        if ne_state_match:
            cover_url = html.unescape(ne_state_match.group("pic")).strip()
            # Ensure it's absolute (already https)
            # It may contain &amp; or other entities, but html.unescape handles.

        # If not found in ne-state, fallback to img src
        if not cover_url:
            image_match = re.search(
                r'<a\b[^>]*class=["\'][^"\']*\bna_pic\b[^"\']*["\'][^>]*>.*?'
                r'<img\b[^>]*src=["\'](?P<src>[^"\']+)["\']',
                row_html,
                flags=re.I | re.S,
            )
            if image_match:
                cover_url = absolutize_url(image_match.group("src"))

        # Ensure cover_url is not a placeholder (if it is, we leave it empty to be filled later)
        if cover_url and is_placeholder_cover(cover_url):
            cover_url = ""

        author = parse_html_row_author(row_html)
        tag_ids = parse_html_row_keywords(row_html, excluded=(author, SOURCE_SITE))

        time_match = re.search(
            r'<span\b[^>]*class=["\'][^"\']*\btime\b[^"\']*["\'][^>]*>(?P<time>.*?)</span>',
            row_html,
            flags=re.I | re.S,
        )
        published_at = parse_list_datetime(time_match.group("time") if time_match else "", now=now)

        seen.add(source_url)
        seeds.append(
            ArticleSeed(
                title=title,
                source_url=source_url,
                published_at=published_at,
                cover_url=cover_url,
                tag_ids=tag_ids,
                author=author,
            )
        )

    return seeds


def fetch_smart_html_by_browser(
    timeout: int,
    max_load_more_clicks: int,
    browser_wait_ms: int,
    show_browser: bool = False,
) -> str:
    """Render NetEase Smart page and click 加载更多 until the final tip appears.

    This mode is intended for one-time historical initialization, because the
    page appends older rows only after JavaScript handles clickLoadMore().
    """
    try:
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise RuntimeError(
            "Browser crawling requires Playwright. Install it with: "
            "uv add playwright && uv run playwright install chromium"
        ) from exc

    timeout_ms = max(timeout * 1000, 1000)

    final_tip_visible_js = """
        () => {
          const tip = document.querySelector('.load_more_tip');
          if (!tip) return false;
          const text = (tip.innerText || tip.textContent || '').trim();
          if (!text.includes('已经到最后')) return false;
          const style = window.getComputedStyle(tip);
          const rect = tip.getBoundingClientRect();
          return style.display !== 'none'
            && style.visibility !== 'hidden'
            && style.opacity !== '0'
            && rect.width >= 0
            && rect.height >= 0;
        }
    """

    load_more_button_visible_js = """
        () => {
          const btn = document.querySelector('.load_more_btn');
          if (!btn) return false;
          const style = window.getComputedStyle(btn);
          const rect = btn.getBoundingClientRect();
          return style.display !== 'none'
            && style.visibility !== 'hidden'
            && style.opacity !== '0'
            && rect.width > 0
            && rect.height > 0;
        }
    """

    click_load_more_js = """
        () => {
          const btn = document.querySelector('.load_more_btn');
          if (!btn) return false;
          btn.scrollIntoView({ block: 'center', inline: 'nearest' });
          btn.click();
          return true;
        }
    """

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=not show_browser)
        page = browser.new_page(
            user_agent=(
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "Chrome/120.0 Safari/537.36"
            ),
            locale="zh-CN",
            viewport={"width": 1366, "height": 900},
        )

        # Block all image requests to prevent onerror from modifying src
        def block_images(route):
            route.abort()
        # page.route("**/*", block_images)  # This will block all resources, but we only want images.
        # Better: only block image requests
        page.route("**/*.{jpg,jpeg,png,gif,webp,svg}", block_images)

        try:
            page.goto(SMART_URL, wait_until="domcontentloaded", timeout=timeout_ms)
            # Remove onerror handlers as a precaution
            page.evaluate("""() => {
                document.querySelectorAll('img').forEach(img => img.onerror = null);
            }""")
            try:
                page.wait_for_load_state("networkidle", timeout=timeout_ms)
            except PlaywrightTimeoutError:
                pass
            page.wait_for_selector(".data_row.news_article", timeout=timeout_ms)

            no_growth_rounds = 0
            for click_index in range(max_load_more_clicks):
                row_count = page.locator(".data_row.news_article").count()

                if page.evaluate(final_tip_visible_js):
                    print(
                        f"browser load-more finished after {click_index} clicks, rows={row_count}",
                        file=sys.stderr,
                    )
                    break

                page.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
                page.wait_for_timeout(300)

                if page.evaluate(final_tip_visible_js):
                    print(
                        f"browser load-more finished after {click_index} clicks, rows={row_count}",
                        file=sys.stderr,
                    )
                    break

                if not page.evaluate(load_more_button_visible_js):
                    print(
                        f"browser load-more stopped: visible button not found, rows={row_count}",
                        file=sys.stderr,
                    )
                    break

                clicked = page.evaluate(click_load_more_js)
                if not clicked:
                    print("browser load-more stopped: button click failed", file=sys.stderr)
                    break

                page.wait_for_timeout(browser_wait_ms)
                # After new content loads, remove onerror again
                page.evaluate("""() => {
                    document.querySelectorAll('img').forEach(img => img.onerror = null);
                }""")

                try:
                    page.wait_for_function(
                        """
                        ([previousCount]) => {
                          const rows = document.querySelectorAll('.data_row.news_article').length;
                          const tip = document.querySelector('.load_more_tip');
                          let finalVisible = false;
                          if (tip) {
                            const text = (tip.innerText || tip.textContent || '').trim();
                            const style = window.getComputedStyle(tip);
                            const rect = tip.getBoundingClientRect();
                            finalVisible = text.includes('已经到最后')
                              && style.display !== 'none'
                              && style.visibility !== 'hidden'
                              && style.opacity !== '0'
                              && rect.width >= 0
                              && rect.height >= 0;
                          }
                          return rows > previousCount || finalVisible;
                        }
                        """,
                        arg=[row_count],
                        timeout=timeout_ms,
                    )
                except PlaywrightTimeoutError:
                    pass

                new_row_count = page.locator(".data_row.news_article").count()
                print(
                    f"browser load-more click {click_index + 1}: rows {row_count} -> {new_row_count}",
                    file=sys.stderr,
                )
                if new_row_count <= row_count:
                    no_growth_rounds += 1
                    if no_growth_rounds >= 3:
                        print("browser load-more stopped: rows did not grow", file=sys.stderr)
                        break
                else:
                    no_growth_rounds = 0
            else:
                print(
                    f"browser load-more stopped: reached --max-load-more-clicks={max_load_more_clicks}",
                    file=sys.stderr,
                )

            return page.content()
        finally:
            browser.close()


def parse_title(page_html: str, fallback: str) -> str:
    match = re.search(r'<h1[^>]+class=["\'][^"\']*\bpost_title\b[^"\']*["\'][^>]*>(.*?)</h1>', page_html, flags=re.I | re.S)
    if match:
        return html_text(match.group(1))
    return meta_content(page_html, "og:title") or fallback


def parse_publish_datetime(page_html: str, fallback: datetime) -> datetime:
    for pattern in (
        r'<html[^>]+data-publishtime=["\']([^"\']+)["\']',
        r'<meta[^>]+property=["\']article:published_time["\'][^>]+content=["\']([^"\']+)["\']',
    ):
        match = re.search(pattern, page_html, flags=re.I | re.S)
        if match:
            return parse_datetime(html.unescape(match.group(1)))
    return fallback


def parse_keywords(page_html: str) -> str:
    keywords = meta_content(page_html, "keywords")
    return normalize_tag_ids(keywords)


def normalize_tag_ids(raw_tags: str, excluded: tuple[str, ...] = ()) -> str:
    """Normalize comma-separated article tags and remove author/source values."""
    excluded_values = {value.strip() for value in excluded if value and value.strip()}
    tags: list[str] = []
    for part in re.split(r"[,，]", raw_tags or ""):
        tag = html.unescape(part).strip()
        if re.match(r"^(?:作者|来源|责任编辑)\s*[:：]", tag):
            continue
        tag = re.sub(r"\s+", " ", tag)
        if not tag or tag in excluded_values:
            continue
        if tag not in tags:
            tags.append(tag)
    return ",".join(tags)


def parse_author_name(page_html: str) -> str:
    """Parse article author/source. The legacy source_site column stores this value."""
    # NetEase Smart article pages often display the content source/author as:
    # <a class="link">机器之心Pro</a>. Prefer this visible value over meta tags,
    # because meta author may be a channel name such as 网易智能.
    value = parse_netease_link_author(page_html)
    if value:
        return value

    for key in ("author", "article:author", "og:article:author"):
        value = clean_author_text(meta_content(page_html, key))
        if value:
            return value

    json_ld_match = re.search(
        r'"author"\s*:\s*(?:"(?P<plain>[^"\\]*(?:\\.[^"\\]*)*)"|\{[^{}]*?"name"\s*:\s*"(?P<named>[^"\\]*(?:\\.[^"\\]*)*)")',
        page_html,
        flags=re.I | re.S,
    )
    if json_ld_match:
        value = clean_author_text(json_ld_match.group("plain") or json_ld_match.group("named") or "")
        if value:
            return value

    patterns = (
        r'<[^>]+class=["\'][^"\']*(?:post_author|author)[^"\']*["\'][^>]*>(?P<author>.*?)</[^>]+>',
        r'(?:作者|文|来源)\s*[:：]\s*(?P<author>[^<\n\r]{1,40})',
    )
    for pattern in patterns:
        match = re.search(pattern, page_html, flags=re.I | re.S)
        if match:
            value = clean_author_text(match.group("author"))
            if value:
                return value
    return ""


def parse_netease_link_author(page_html: str) -> str:
    """Prefer NetEase visible source/author link, e.g. <a class="link">机器之心Pro</a>."""
    info_fragments: list[str] = []

    for pattern in (
        r'<div[^>]+class=["\'][^"\']*\bpost_info\b[^"\']*["\'][^>]*>(?P<body>.*?)</div>',
        r'<div[^>]+class=["\'][^"\']*\bpost_time_source\b[^"\']*["\'][^>]*>(?P<body>.*?)</div>',
        r'<p[^>]+class=["\'][^"\']*\bpost_info\b[^"\']*["\'][^>]*>(?P<body>.*?)</p>',
    ):
        match = re.search(pattern, page_html, flags=re.I | re.S)
        if match:
            info_fragments.append(match.group("body"))

    # First search only in article meta info to avoid matching navigation links.
    for fragment in info_fragments:
        value = parse_first_link_class_author(fragment)
        if value:
            return value

    # Fallback: search around labels such as 来源/作者 only.
    nearby_match = re.search(
        r'(?:来源|作者|本文来自)[^<]{0,20}'
        r'<a\b[^>]*class=["\'][^"\']*\blink\b[^"\']*["\'][^>]*>(?P<author>.*?)</a>',
        page_html,
        flags=re.I | re.S,
    )
    if nearby_match:
        return clean_author_text(nearby_match.group("author"))

    return ""


def parse_first_link_class_author(fragment: str) -> str:
    for match in re.finditer(
        r'<a\b[^>]*class=["\'][^"\']*\blink\b[^"\']*["\'][^>]*>(?P<author>.*?)</a>',
        fragment,
        flags=re.I | re.S,
    ):
        value = clean_author_text(match.group("author"))
        if value:
            return value
    return ""


def clean_author_text(value: str) -> str:
    value = html_text(value) if "<" in value else html.unescape(value or "")
    value = re.sub(r"\s+", " ", value).strip()
    value = re.sub(r"^(?:作者|来源|文|责任编辑)\s*[:：]\s*", "", value).strip()
    value = re.split(r"[，,；;｜|]", value)[0].strip()
    if not value or len(value) > 30 or value in INVALID_AUTHOR_NAMES:
        return ""
    return value


def normalize_article_content_html(content_html: str) -> str:
    """Convert NetEase centered paragraphs into headings before Markdown conversion."""
    content_html = re.sub(r"<script\b.*?</script>", "", content_html, flags=re.I | re.S)

    paragraph_pattern = re.compile(r"<p\b(?P<attrs>[^>]*)>(?P<body>.*?)</p>", flags=re.I | re.S)

    def replace_center_paragraph(match: re.Match[str]) -> str:
        attrs = match.group("attrs") or ""
        style_match = re.search(r'\bstyle\s*=\s*(["\'])(?P<style>.*?)\1', attrs, flags=re.I | re.S)
        if not style_match:
            return match.group(0)

        style = html.unescape(style_match.group("style")).replace(" ", "").lower()
        if "text-align:center" not in style:
            return match.group(0)

        body = match.group("body").strip()
        if not html_text(body):
            return match.group(0)
        return f"<h2>{body}</h2>"

    return paragraph_pattern.sub(replace_center_paragraph, content_html)


def parse_article_content(page_html: str) -> tuple[str, str, int]:
    match = re.search(
        r'<div[^>]+class=["\'][^"\']*\bpost_body\b[^"\']*["\'][^>]*>(?P<body>.*?)'
        r'(?:<div[^>]+class=["\'][^"\']*\bpost_statement\b|<div[^>]+class=["\'][^"\']*\bpost_crumb\b|</article>|</body>)',
        page_html,
        flags=re.I | re.S,
    )
    content_html = match.group("body").strip() if match else ""
    if not content_html:
        raise ValueError("Cannot parse article content")
    content_html = normalize_article_content_html(content_html)
    text = html_text(content_html)
    return content_html, text, len(text)


def is_placeholder_cover(url: str) -> bool:
    """Return True if the URL points to a NetEase placeholder error image."""
    if not url:
        return True
    url_lower = url.lower()
    return any(pattern in url_lower for pattern in PLACEHOLDER_COVER_PATTERNS)


def parse_cover_url(content_html: str, page_html: str) -> str:
    """
    Extract the first non-placeholder image src from the article content.
    If none found, fall back to og:image meta tag (if not placeholder).
    """
    # Search inside the article body for img tags
    for match in re.finditer(r'<img\b[^>]+src=["\']([^"\']+)["\']', content_html, flags=re.I | re.S):
        src = html.unescape(match.group(1)).strip()
        if not is_placeholder_cover(src):
            return src

    # Fallback to meta og:image (if present and not placeholder)
    meta_img = meta_content(page_html, "og:image")
    if meta_img and not is_placeholder_cover(meta_img):
        return meta_img

    return ""


def build_summary(page_html: str, text_content: str) -> str:
    summary = meta_content(page_html, "description") or meta_content(page_html, "og:description")
    summary = re.sub(r"\s+", " ", summary).strip()
    if summary:
        return summary
    return text_content[:160]


def build_record(seed: ArticleSeed, page_html: str) -> ArticleRecord:
    published_at = parse_publish_datetime(page_html, seed.published_at)
    create_time = published_at.strftime("%Y-%m-%d %H:%M")
    category_id = 1
    report_code = build_report_code(create_time, category_id, seed.source_url)
    title = parse_title(page_html, seed.title)
    content_html, text_content, word_count = parse_article_content(page_html)
    author = parse_author_name(page_html) or seed.author or SOURCE_SITE
    tag_ids = normalize_tag_ids(seed.tag_ids or parse_keywords(page_html), excluded=(author, SOURCE_SITE))

    # Determine cover URL: prefer seed.cover_url (list thumbnail) if not placeholder,
    # otherwise try to extract from article content.
    if seed.cover_url and not is_placeholder_cover(seed.cover_url):
        cover_url = seed.cover_url
    else:
        cover_url = parse_cover_url(content_html, page_html)
        if is_placeholder_cover(cover_url):
            cover_url = ""

    return ArticleRecord(
        report_code=report_code,
        report_title=title,
        report_summary=seed.summary or build_summary(page_html, text_content),
        cover_url=cover_url,
        category_id=category_id,
        tag_ids=tag_ids,
        report_content=html_to_markdown(content_html),
        word_count=word_count,
        source_site=author,
        source_url=seed.source_url,
        create_time=create_time,
    )


def table_columns(conn: sqlite3.Connection, table_name: str) -> list[str]:
    # Whitelist to prevent SQL injection via f-string
    _ALLOWED_TABLES = {"daily_report", "report_category", "report_tag", "sqlite_master"}
    if table_name not in _ALLOWED_TABLES:
        raise ValueError(f"table_columns: disallowed table name {table_name!r}")
    return [row[1] for row in conn.execute(f"PRAGMA table_info({table_name})").fetchall()]


def migrate_daily_report_schema(conn: sqlite3.Connection) -> None:
    columns = table_columns(conn, "daily_report")
    expected_columns = [
        "id",
        "report_code",
        "report_title",
        "report_summary",
        "cover_url",
        "category_id",
        "tag_ids",
        "report_content",
        "word_count",
        "source_site",
        "source_url",
        "create_time",
        "is_delete",
    ]
    if not columns or columns == expected_columns:
        return
    raise RuntimeError(
        "Existing daily_report schema does not match src/sql/blog.sql. "
        "Remove or migrate the SQLite file before crawling."
    )


def init_db(db_path: Path, schema_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.executescript(schema_path.read_text(encoding="utf-8"))
    migrate_daily_report_schema(conn)
    return conn


def upsert_records(conn: sqlite3.Connection, records: list[ArticleRecord]) -> int:
    sql = """
        INSERT INTO daily_report (
          report_code, report_title, report_summary,
          cover_url, category_id, tag_ids, report_content, word_count,
          source_site, source_url, create_time
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(report_code) DO UPDATE SET
          report_title = excluded.report_title,
          report_summary = excluded.report_summary,
          cover_url = excluded.cover_url,
          category_id = excluded.category_id,
          tag_ids = excluded.tag_ids,
          report_content = excluded.report_content,
          word_count = excluded.word_count,
          source_site = excluded.source_site,
          source_url = excluded.source_url,
          create_time = excluded.create_time,
          is_delete = 0
    """
    rows = [
        (
            record.report_code,
            record.report_title,
            record.report_summary,
            record.cover_url,
            record.category_id,
            record.tag_ids,
            record.report_content,
            record.word_count,
            record.source_site,
            record.source_url,
            record.create_time,
        )
        for record in records
    ]
    with conn:
        conn.executemany(sql, rows)
    return len(rows)


def crawl_recent(args: argparse.Namespace) -> list[ArticleRecord]:
    cutoff = None if args.hours <= 0 else datetime.now(SHANGHAI_TZ) - timedelta(hours=args.hours)
    seeds: list[ArticleSeed] = []
    seen: set[str] = set()

    def add_seed(seed: ArticleSeed) -> bool:
        if cutoff is not None and seed.published_at < cutoff:
            return False
        if seed.source_url in seen:
            return False
        seen.add(seed.source_url)
        seeds.append(seed)
        return True

    if args.seed_source in ("html", "both"):
        try:
            html_seeds = seeds_from_smart_html(fetch_text(SMART_URL, timeout=args.timeout))
            print(f"found {len(html_seeds)} article seeds from {SMART_URL}", file=sys.stderr)
            for seed in html_seeds:
                add_seed(seed)
        except Exception as exc:
            if args.seed_source == "html":
                raise
            print(f"skip smart HTML list: {exc}", file=sys.stderr)

    if args.seed_source == "browser":
        rendered_html = fetch_smart_html_by_browser(
            timeout=args.timeout,
            max_load_more_clicks=args.max_load_more_clicks,
            browser_wait_ms=args.browser_wait_ms,
            show_browser=args.show_browser,
        )
        browser_seeds = seeds_from_smart_html(rendered_html)
        print(f"found {len(browser_seeds)} rendered article seeds from browser", file=sys.stderr)
        for seed in browser_seeds:
            add_seed(seed)

    if args.seed_source in ("jsonp", "both") and args.pages > 0:
        for page in range(args.pages):
            try:
                page_seeds = seeds_from_hot_list(fetch_hot_list_page(page, timeout=args.timeout))
            except Exception as exc:
                if page == 0 and args.seed_source == "jsonp":
                    raise
                print(
                    f"stop at hot-list page {page}: {exc}. "
                    "NetEase JSONP pagination endpoint may not exist.",
                    file=sys.stderr,
                )
                break

            has_recent = False
            for seed in page_seeds:
                if cutoff is None or seed.published_at >= cutoff:
                    has_recent = True
                add_seed(seed)

            if cutoff is not None and page_seeds and not has_recent:
                break

    if args.limit:
        seeds = seeds[: args.limit]

    records: list[ArticleRecord] = []
    for index, seed in enumerate(seeds, start=1):
        print(f"[{index}/{len(seeds)}] fetching {seed.title}", file=sys.stderr)
        try:
            detail_html = fetch_text(seed.source_url, timeout=args.timeout)
            records.append(build_record(seed, detail_html))
        except Exception as exc:
            print(f"skip {seed.source_url}: {exc}", file=sys.stderr)
        time.sleep(args.sleep)
    return records


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Crawl NetEase Smart articles into SQLite."
    )
    parser.add_argument("--db", type=Path, default=default_db_path(), help="SQLite database path.")
    parser.add_argument("--schema", type=Path, default=default_schema_path(), help="SQLite schema SQL path.")
    parser.add_argument("--hours", type=int, default=24, help="Only crawl articles published within this many hours. 0 means no time limit.")
    parser.add_argument("--pages", type=int, default=1, help="Maximum JSONP hot-list pages to scan. 0 disables JSONP crawling.")
    parser.add_argument("--seed-source", choices=("html", "jsonp", "both", "browser"), default="both", help="Where to collect article links: static HTML, JSONP hot-list, both, or browser-rendered load-more page.")
    parser.add_argument("--max-load-more-clicks", type=int, default=DEFAULT_MAX_LOAD_MORE_CLICKS, help="Browser mode: maximum times to click 加载更多.")
    parser.add_argument("--browser-wait-ms", type=int, default=DEFAULT_BROWSER_WAIT_MS, help="Browser mode: wait milliseconds after each load-more click.")
    parser.add_argument("--show-browser", action="store_true", help="Browser mode: show Chromium instead of running headless.")
    parser.add_argument("--limit", type=int, default=0, help="Limit article count for testing. 0 means no limit.")
    parser.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT_SECONDS, help="HTTP timeout seconds.")
    parser.add_argument("--sleep", type=float, default=DEFAULT_SLEEP_SECONDS, help="Delay between article requests.")
    parser.add_argument("--dry-run", action="store_true", help="Fetch and parse, but do not write the database.")
    parser.add_argument("--skip-export", action="store_true", help="Do not refresh the frontend JSON after writing SQLite.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    records = crawl_recent(args)

    if args.dry_run:
        print(json.dumps([record.__dict__ for record in records], ensure_ascii=False, indent=2))
        print(f"dry run parsed {len(records)} records", file=sys.stderr)
        return 0

    conn = init_db(args.db, args.schema)
    try:
        count = upsert_records(conn, records)
    finally:
        conn.close()

    print(f"upserted {count} records into {args.db}")
    if not args.skip_export:
        from export_daily_report_json import export_rows

        output_path = default_export_path()
        payload = {
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "sourceDb": str(args.db),
            "articles": export_rows(args.db),
        }
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"exported frontend data to {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())