#!/usr/bin/env python3
"""Crawl recent NetEase Smart hot-list articles into the daily_report SQLite table."""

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
from urllib.request import Request, urlopen

from daily_report_utils import build_report_code, html_to_markdown


BASE_URL = "https://tech.163.com"
SMART_URL = f"{BASE_URL}/smart/"
HOT_LIST_URL = "https://tech.163.com/special/00097UHL/smart_datalist{suffix}.js?callback=data_callback"
SOURCE_SITE = "网易智能"
DEFAULT_TIMEOUT_SECONDS = 20
DEFAULT_SLEEP_SECONDS = 0.8
SHANGHAI_TZ = timezone(timedelta(hours=8))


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


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def default_db_path() -> Path:
    return project_root() / "src" / "crawler" / "data" / "daily_report.sqlite3"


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
    if page <= 0:
        suffix = ""
    elif page < 10:
        suffix = f"_0{page}"
    else:
        suffix = f"_{page}"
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


def seeds_from_hot_list(items: list[dict[str, object]]) -> list[ArticleSeed]:
    seeds: list[ArticleSeed] = []
    seen: set[str] = set()
    for item in items:
        title = clean_json_text(item.get("title"))
        source_url = clean_json_text(item.get("docurl"))
        publish_time = clean_json_text(item.get("time"))
        if not title or not source_url or not publish_time or source_url in seen:
            continue

        seen.add(source_url)
        keywords = item.get("keywords")
        tags: list[str] = []
        author = clean_json_text(item.get("label"))
        if isinstance(keywords, list):
            for keyword in keywords:
                if isinstance(keyword, dict):
                    keyname = clean_json_text(keyword.get("keyname"))
                    if keyname:
                        tags.append(keyname)

        seeds.append(
            ArticleSeed(
                title=title,
                source_url=source_url,
                published_at=parse_datetime(publish_time),
                summary=clean_json_text(item.get("desc")),
                cover_url=clean_json_text(item.get("imgurl")) or clean_json_text(item.get("add1")),
                tag_ids=normalize_tag_ids(",".join(dict.fromkeys(tags)), excluded=(author, SOURCE_SITE)),
                author=author,
            )
        )
    return seeds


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
    """Parse the article author. The legacy source_site column stores this value."""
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
        r'(?:作者|文)\s*[:：]\s*(?P<author>[^<\n\r]{1,40})',
    )
    for pattern in patterns:
        match = re.search(pattern, page_html, flags=re.I | re.S)
        if match:
            value = clean_author_text(match.group("author"))
            if value:
                return value
    return ""


def clean_author_text(value: str) -> str:
    value = html_text(value) if "<" in value else html.unescape(value or "")
    value = re.sub(r"\s+", " ", value).strip()
    value = re.sub(r"^(?:作者|来源|文|责任编辑)\s*[:：]\s*", "", value).strip()
    value = re.split(r"[，,；;｜|]", value)[0].strip()
    if not value or len(value) > 30:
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


def parse_cover_url(content_html: str, page_html: str) -> str:
    image_match = re.search(r'<img\b[^>]+\bsrc=["\']([^"\']+)["\']', content_html, flags=re.I | re.S)
    if image_match:
        return html.unescape(image_match.group(1)).strip()
    return meta_content(page_html, "og:image")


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

    return ArticleRecord(
        report_code=report_code,
        report_title=title,
        report_summary=seed.summary or build_summary(page_html, text_content),
        cover_url=seed.cover_url or parse_cover_url(content_html, page_html),
        category_id=category_id,
        tag_ids=tag_ids,
        report_content=html_to_markdown(content_html),
        word_count=word_count,
        source_site=author,
        source_url=seed.source_url,
        create_time=create_time,
    )


def table_columns(conn: sqlite3.Connection, table_name: str) -> list[str]:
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
    cutoff = datetime.now(SHANGHAI_TZ) - timedelta(hours=args.hours)
    seeds: list[ArticleSeed] = []
    seen: set[str] = set()
    for page in range(args.pages):
        try:
            page_seeds = seeds_from_hot_list(fetch_hot_list_page(page, timeout=args.timeout))
        except Exception as exc:
            if page == 0:
                raise
            print(f"stop at hot-list page {page}: {exc}", file=sys.stderr)
            break

        has_recent = False
        for seed in page_seeds:
            if seed.published_at >= cutoff:
                has_recent = True
                if seed.source_url not in seen:
                    seen.add(seed.source_url)
                    seeds.append(seed)
        if page_seeds and not has_recent:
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
        description="Crawl NetEase Smart 今日热点 articles from the last N hours into SQLite."
    )
    parser.add_argument("--db", type=Path, default=default_db_path(), help="SQLite database path.")
    parser.add_argument("--schema", type=Path, default=default_schema_path(), help="SQLite schema SQL path.")
    parser.add_argument("--hours", type=int, default=24, help="Only crawl articles published within this many hours.")
    parser.add_argument("--pages", type=int, default=1, help="Maximum 今日热点 list pages to scan.")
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
