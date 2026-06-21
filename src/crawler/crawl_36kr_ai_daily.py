#!/usr/bin/env python3
"""Crawl recent 36Kr AI articles into the daily_report SQLite table."""

from __future__ import annotations

import argparse
import html
import json
import re
import sqlite3
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


BASE_URL = "https://36kr.com"
AI_URL = "https://36kr.com/information/AI/"
SOURCE_SITE = "36Kr"
DEFAULT_TIMEOUT_SECONDS = 20
DEFAULT_SLEEP_SECONDS = 0.8
SHANGHAI_TZ = timezone(timedelta(hours=8))


@dataclass(frozen=True)
class ArticleSeed:
    item_id: int
    title: str
    summary: str
    cover_url: str
    author_name: str
    publish_time_ms: int
    source_url: str


@dataclass(frozen=True)
class ArticleRecord:
    report_code: str
    report_date: str
    report_title: str
    report_summary: str
    cover_url: str
    category_id: int
    tag_ids: str
    report_content: str
    word_count: int
    source_site: str
    source_url: str
    published_at: str


class TextExtractor(HTMLParser):
    BLOCK_TAGS = {"p", "div", "br", "h1", "h2", "h3", "h4", "li"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self.BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in self.BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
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
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": BASE_URL + "/",
        },
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read().decode(charset, errors="replace")
    except (HTTPError, URLError, TimeoutError) as exc:
        raise RuntimeError(f"Fetch failed: {url} ({exc})") from exc


def extract_initial_state(page_html: str) -> dict[str, Any]:
    marker = "window.initialState="
    start = page_html.find(marker)
    if start == -1:
        raise ValueError("Cannot find window.initialState in page HTML")

    json_start = start + len(marker)
    decoder = json.JSONDecoder()
    state, _ = decoder.raw_decode(page_html[json_start:])
    if not isinstance(state, dict):
        raise ValueError("window.initialState is not a JSON object")
    return state


def seeds_from_ai_page(page_html: str) -> list[ArticleSeed]:
    state = extract_initial_state(page_html)
    items = (
        state.get("information", {})
        .get("informationList", {})
        .get("itemList", [])
    )
    seeds: list[ArticleSeed] = []

    for item in items:
        material = item.get("templateMaterial") or {}
        item_id = item.get("itemId") or material.get("itemId")
        publish_time = material.get("publishTime")
        title = material.get("widgetTitle") or ""
        if not item_id or not publish_time or not title:
            continue

        seeds.append(
            ArticleSeed(
                item_id=int(item_id),
                title=title.strip(),
                summary=(material.get("summary") or "").strip(),
                cover_url=(material.get("widgetImage") or "").strip(),
                author_name=(material.get("authorName") or "").strip(),
                publish_time_ms=int(publish_time),
                source_url=f"{BASE_URL}/p/{item_id}",
            )
        )

    return seeds


def fetch_article_detail(seed: ArticleSeed, timeout: int) -> dict[str, Any]:
    detail_html = fetch_text(seed.source_url, timeout=timeout)
    state = extract_initial_state(detail_html)
    detail = (
        state.get("articleDetail", {})
        .get("articleDetailData", {})
    )
    if detail.get("code") != 0:
        raise ValueError(f"Article detail unavailable: {seed.source_url}")

    data = detail.get("data") or {}
    if not data:
        raise ValueError(f"Article detail is empty: {seed.source_url}")
    return data


def publish_datetime(ms: int) -> datetime:
    return datetime.fromtimestamp(ms / 1000, tz=SHANGHAI_TZ)


def strip_html(content: str) -> str:
    parser = TextExtractor()
    parser.feed(html.unescape(content or ""))
    return parser.text()


def build_report_code(item_id: int) -> str:
    return str(item_id)


def build_record(seed: ArticleSeed, detail: dict[str, Any]) -> ArticleRecord:
    item_id = int(detail.get("itemId") or seed.item_id)
    title = (detail.get("widgetTitle") or seed.title).strip()
    summary = (detail.get("summary") or seed.summary).strip()
    cover_url = (detail.get("popinImage") or seed.cover_url).strip()
    source_url = f"{BASE_URL}/p/{item_id}"
    content = detail.get("widgetContent") or ""
    text_content = strip_html(content)
    published_at = publish_datetime(int(detail.get("publishTime") or seed.publish_time_ms))

    return ArticleRecord(
        report_code=build_report_code(item_id),
        report_date=published_at.date().isoformat(),
        report_title=title,
        report_summary=summary,
        cover_url=cover_url,
        category_id=1,
        tag_ids="AI",
        report_content=content,
        word_count=len(text_content),
        source_site=SOURCE_SITE,
        source_url=source_url,
        published_at=published_at.strftime("%Y-%m-%d %H:%M:%S"),
    )


def table_columns(conn: sqlite3.Connection, table_name: str) -> list[str]:
    return [row[1] for row in conn.execute(f"PRAGMA table_info({table_name})").fetchall()]


def migrate_daily_report_schema(conn: sqlite3.Connection, schema_path: Path) -> None:
    columns = table_columns(conn, "daily_report")
    if not columns or "report_slug" not in columns:
        return

    with conn:
        conn.execute("ALTER TABLE daily_report RENAME TO daily_report_legacy")
        conn.execute("DROP TRIGGER IF EXISTS trg_daily_report_update_time")
        for index_name in (
            "idx_daily_report_date",
            "idx_daily_report_slug",
            "idx_daily_report_category_id",
            "idx_daily_report_source_site",
            "idx_daily_report_create_time",
            "idx_daily_report_is_delete",
        ):
            conn.execute(f"DROP INDEX IF EXISTS {index_name}")
        conn.executescript(schema_path.read_text(encoding="utf-8"))
        conn.execute(
            """
            INSERT INTO daily_report (
              id, report_code, report_date, report_title, report_summary,
              cover_url, category_id, tag_ids, report_content, word_count,
              source_site, source_url, view_count, create_time, update_time, is_delete
            )
            SELECT
              id, replace(report_code, '36kr:', ''), report_date, report_title, report_summary,
              cover_url, category_id,
              replace(replace(tag_ids, ',36Kr', ''), '36Kr,', '') AS tag_ids,
              report_content, word_count, source_site, source_url, view_count,
              create_time, update_time, is_delete
            FROM daily_report_legacy
            """
        )
        conn.execute("DROP TABLE daily_report_legacy")


def init_db(db_path: Path, schema_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.executescript(schema_path.read_text(encoding="utf-8"))
    migrate_daily_report_schema(conn, schema_path)
    return conn


def upsert_records(conn: sqlite3.Connection, records: list[ArticleRecord]) -> int:
    sql = """
        INSERT INTO daily_report (
          report_code, report_date, report_title, report_summary,
          cover_url, category_id, tag_ids, report_content, word_count,
          source_site, source_url, create_time, update_time
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(report_code) DO UPDATE SET
          report_date = excluded.report_date,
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
          update_time = excluded.update_time
    """
    rows = [
        (
            record.report_code,
            record.report_date,
            record.report_title,
            record.report_summary,
            record.cover_url,
            record.category_id,
            record.tag_ids,
            record.report_content,
            record.word_count,
            record.source_site,
            record.source_url,
            record.published_at,
            record.published_at,
        )
        for record in records
    ]
    with conn:
        conn.executemany(sql, rows)
    return len(rows)


def crawl_recent(args: argparse.Namespace) -> list[ArticleRecord]:
    now = datetime.now(SHANGHAI_TZ)
    cutoff = now - timedelta(hours=args.hours)
    list_html = fetch_text(AI_URL, timeout=args.timeout)
    seeds = seeds_from_ai_page(list_html)

    recent_seeds = [
        seed for seed in seeds
        if publish_datetime(seed.publish_time_ms) >= cutoff
    ]
    if args.limit:
        recent_seeds = recent_seeds[: args.limit]

    records: list[ArticleRecord] = []
    for index, seed in enumerate(recent_seeds, start=1):
        print(f"[{index}/{len(recent_seeds)}] fetching {seed.item_id} {seed.title}", file=sys.stderr)
        try:
            detail = fetch_article_detail(seed, timeout=args.timeout)
            records.append(build_record(seed, detail))
        except Exception as exc:
            print(f"skip {seed.source_url}: {exc}", file=sys.stderr)
        time.sleep(args.sleep)

    return records


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Crawl 36Kr AI articles from the last N hours into SQLite."
    )
    parser.add_argument("--db", type=Path, default=default_db_path(), help="SQLite database path.")
    parser.add_argument("--schema", type=Path, default=default_schema_path(), help="SQLite schema SQL path.")
    parser.add_argument("--hours", type=int, default=24, help="Only crawl articles published within this many hours.")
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
