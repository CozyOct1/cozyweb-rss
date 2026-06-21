#!/usr/bin/env python3
"""Export daily_report rows from SQLite for the static daily page."""

from __future__ import annotations

import argparse
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


CATEGORY_NAMES = {
    0: "其他",
    1: "资讯",
    2: "论文",
    3: "项目",
}


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def default_db_path() -> Path:
    return project_root() / "src" / "crawler" / "data" / "daily_report.sqlite3"


def default_output_path() -> Path:
    return project_root() / "assets" / "data" / "daily-report.json"


def split_tags(value: str) -> list[str]:
    tags = value.replace("，", ",").replace("|", ",").split(",")
    return [tag.strip() for tag in tags if tag.strip()]


def export_rows(db_path: Path) -> list[dict[str, object]]:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            """
            SELECT
              id, report_code, report_date, report_title, report_summary,
              cover_url, category_id, tag_ids, word_count, source_site,
              source_url, view_count, create_time
            FROM daily_report
            WHERE is_delete = 0
            ORDER BY report_date DESC, create_time DESC, id DESC
            """
        ).fetchall()
    finally:
        conn.close()

    articles: list[dict[str, object]] = []
    for row in rows:
        category_id = int(row["category_id"] or 0)
        articles.append(
            {
                "id": row["id"],
                "report_code": row["report_code"],
                "date": row["report_date"],
                "title": row["report_title"],
                "summary": row["report_summary"],
                "coverUrl": row["cover_url"],
                "categoryId": category_id,
                "categoryName": CATEGORY_NAMES.get(category_id, "其他"),
                "tags": split_tags(row["tag_ids"] or ""),
                "wordCount": int(row["word_count"] or 0),
                "sourceSite": row["source_site"] or "其他",
                "sourceUrl": row["source_url"] or "",
                "views": int(row["view_count"] or 0),
                "createdAt": row["create_time"],
            }
        )
    return articles


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export daily_report SQLite rows to frontend JSON.")
    parser.add_argument("--db", type=Path, default=default_db_path(), help="SQLite database path.")
    parser.add_argument("--output", type=Path, default=default_output_path(), help="Output JSON path.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    articles = export_rows(args.db)
    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceDb": str(args.db),
        "articles": articles,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"exported {len(articles)} records to {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
