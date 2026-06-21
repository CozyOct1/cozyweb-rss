CREATE TABLE IF NOT EXISTS daily_report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  report_code TEXT NOT NULL,
  report_date TEXT NOT NULL,
  report_title TEXT NOT NULL DEFAULT '',
  report_summary TEXT NOT NULL DEFAULT '',
  cover_url TEXT NOT NULL DEFAULT '',

  category_id INTEGER NOT NULL DEFAULT 0,
  tag_ids TEXT NOT NULL DEFAULT '',

  report_content TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,

  source_site TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',

  view_count INTEGER NOT NULL DEFAULT 0,

  create_time TEXT NOT NULL,
  update_time TEXT NOT NULL,
  is_delete INTEGER NOT NULL DEFAULT 0,

  UNIQUE (report_code),
  CHECK (word_count >= 0),
  CHECK (view_count >= 0),
  CHECK (is_delete IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_daily_report_date ON daily_report (report_date);
CREATE INDEX IF NOT EXISTS idx_daily_report_category_id ON daily_report (category_id);
CREATE INDEX IF NOT EXISTS idx_daily_report_source_site ON daily_report (source_site);
CREATE INDEX IF NOT EXISTS idx_daily_report_create_time ON daily_report (create_time);
CREATE INDEX IF NOT EXISTS idx_daily_report_is_delete ON daily_report (is_delete);
