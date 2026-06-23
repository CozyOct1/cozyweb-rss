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


from daily_report_utils import default_db_path, project_root


def default_output_path() -> Path:
    return project_root() / "assets" / "data" / "daily-report.json"


def default_details_dir() -> Path:
    return project_root() / "assets" / "data" / "daily-reports"


def split_tags(value: str) -> list[str]:
    tags = value.replace("，", ",").replace("|", ",").split(",")
    return [tag.strip() for tag in tags if tag.strip()]


def detail_filename(report_code: str) -> str:
    safe_name = "".join(char if char.isalnum() or char in "-_" else "-" for char in report_code)
    return f"{safe_name}.json"


def reset_details_dir(details_dir: Path) -> None:
    details_dir.mkdir(parents=True, exist_ok=True)
    # No longer deletes all files upfront — old files are cleaned after writing new ones


def export_rows(db_path: Path, details_dir: Path | None = None) -> list[dict[str, object]]:
    details_dir = details_dir or default_details_dir()
    reset_details_dir(details_dir)

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            """
            SELECT
              id, report_code, report_title, report_summary,
              cover_url, category_id, tag_ids, report_content, word_count, source_site,
              source_url, create_time
            FROM daily_report
            WHERE is_delete = 0
            ORDER BY create_time DESC, id DESC
            """
        ).fetchall()
    finally:
        conn.close()

    written_filenames: set[str] = set()
    articles: list[dict[str, object]] = []
    for row in rows:
        category_id = int(row["category_id"] or 0)
        report_code = row["report_code"]
        content_url = f"/assets/data/daily-reports/{detail_filename(report_code)}"
        article = {
            "id": row["id"],
            "report_code": report_code,
            "date": row["create_time"],
            "title": row["report_title"],
            "summary": row["report_summary"],
            "coverUrl": row["cover_url"],
            "categoryId": category_id,
            "categoryName": CATEGORY_NAMES.get(category_id, "其他"),
            "tags": split_tags(row["tag_ids"] or ""),
            "wordCount": int(row["word_count"] or 0),
            "sourceSite": row["source_site"] or "其他",
            "sourceUrl": row["source_url"] or "",
            "createdAt": row["create_time"],
            "contentUrl": content_url,
        }
        detail = {
            **article,
            "content": row["report_content"] or "",
        }
        detail_path = details_dir / detail_filename(report_code)
        detail_path.write_text(json.dumps(detail, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        detail_path.chmod(0o644)
        written_filenames.add(detail_path.name)
        articles.append(
            article
        )
    # Atomic cleanup: remove old files not in the current export set
    for old_path in details_dir.glob("*.json"):
        if old_path.name not in written_filenames:
            old_path.unlink()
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
    args.output.chmod(0o644)
    print(f"exported {len(articles)} records to {args.output} and {default_details_dir()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
