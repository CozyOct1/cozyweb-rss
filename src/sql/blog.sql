-- 日报 / 资讯 / 论文 / 项目聚合内容表
CREATE TABLE IF NOT EXISTS daily_report (
  -- 主键ID
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  -- 内容唯一编码，固定格式：
  -- DR-YYYYMMDD-C分类ID-来源哈希
  -- 示例：DR-20260621-C1-A1B2C3D4
  -- C0=其他，C1=资讯，C2=论文，C3=项目
  report_code TEXT NOT NULL,

  -- 内容标题
  report_title TEXT NOT NULL DEFAULT '',

  -- 内容摘要
  report_summary TEXT NOT NULL DEFAULT '',

  -- 封面图url
  cover_url TEXT NOT NULL DEFAULT '',

  -- 分类ID：
  -- 0 其他 / 未分类
  -- 1 资讯
  -- 2 论文
  -- 3 项目
  category_id INTEGER NOT NULL DEFAULT 0,

  -- 标签字符列表，字段名保留为 tag_ids
  -- 实际存储的是具体标签字符，不是标签ID
  -- 多个标签使用英文逗号分隔
  -- 示例：具身智能,Vision Pro,智元,人工智能,联想,千寻智能,融资,机器人,浙江大学,飞行机器人
  tag_ids TEXT NOT NULL DEFAULT '',

  -- 正文内容，统一存储 Markdown 格式
  -- 如果爬虫抓取的是 HTML，入库前必须解析并转换为 Markdown
  -- 需要保留标题层级、段落、列表、引用、代码块、图片、链接、表格等结构
  report_content TEXT NOT NULL DEFAULT '',

  -- 内容字数
  word_count INTEGER NOT NULL DEFAULT 0,

  -- 来源站点，例如：36Kr、arXiv、GitHub
  source_site TEXT NOT NULL DEFAULT '',

  -- 原文链接
  source_url TEXT NOT NULL DEFAULT '',

  -- 创建时间，格式：YYYY-MM-DD HH:MM
  -- 示例：2026-06-21 09:44
  create_time TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M', 'now', 'localtime')),

  -- 逻辑删除标识：
  -- 0 未删除
  -- 1 已删除
  is_delete INTEGER NOT NULL DEFAULT 0,

  -- 内容编码唯一
  UNIQUE (report_code),

  -- 字数不能小于 0
  CHECK (word_count >= 0),

  -- 分类ID限制：
  -- 0 其他 / 未分类
  -- 1 资讯
  -- 2 论文
  -- 3 项目
  CHECK (category_id IN (0, 1, 2, 3)),

  -- 内容唯一编码格式限制：
  -- DR-YYYYMMDD-C分类ID-8位大写十六进制哈希
  CHECK (
    report_code GLOB
    'DR-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-C[0-3]-[0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F][0-9A-F]'
  ),

  -- 创建时间格式限制：YYYY-MM-DD HH:MM
  CHECK (
    length(create_time) = 16
    AND create_time GLOB
    '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]'
  ),

  -- 逻辑删除值限制
  CHECK (is_delete IN (0, 1))
);

-- 按分类ID查询
CREATE INDEX IF NOT EXISTS idx_daily_report_category_id
ON daily_report (category_id);

-- 按来源站点查询
CREATE INDEX IF NOT EXISTS idx_daily_report_source_site
ON daily_report (source_site);

-- 按创建时间排序或查询
CREATE INDEX IF NOT EXISTS idx_daily_report_create_time
ON daily_report (create_time);

-- 按逻辑删除状态过滤
CREATE INDEX IF NOT EXISTS idx_daily_report_is_delete
ON daily_report (is_delete);

-- 常用列表查询索引：
-- 例如 WHERE is_delete = 0 AND category_id = 1 ORDER BY create_time DESC
CREATE INDEX IF NOT EXISTS idx_daily_report_list
ON daily_report (is_delete, category_id, create_time);
