#!/usr/bin/env python3
"""
每日日报聚合脚本
读取指定日期的 DR-YYYYMMDD-*.json 文件，生成 Markdown 格式日报。
默认使用昨天（北京时间），也可通过 --date 参数指定。
"""

import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from collections import Counter

# 北京时区
BJT = timezone(timedelta(hours=8))

# 项目根目录
PROJECT_DIR = "/data/workspace/cozyweb-homepage"
# 日报 JSON 文件目录
REPORTS_DIR = os.path.join(PROJECT_DIR, "assets", "data", "daily-reports")

def get_target_date(args=None):
    """获取目标日期，默认昨天（北京时间）"""
    if args and len(args) > 1:
        try:
            return args[1]  # 命令行传入 YYYYMMDD
        except:
            pass
    yesterday = datetime.now(BJT) - timedelta(days=1)
    return yesterday.strftime("%Y%m%d")

def load_reports(date_str):
    """读取指定日期的所有日报文件，按时间排序"""
    pattern = f"DR-{date_str}-C1-*.json"
    import glob
    files = sorted(glob.glob(os.path.join(REPORTS_DIR, pattern)))

    reports = []
    for fpath in files:
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
        reports.append(data)

    # 按 createdAt 排序
    reports.sort(key=lambda r: r.get("createdAt", ""))
    return reports

def clean_content(content, max_len=200):
    """清理内容中的图片 Markdown，截取片段"""
    if not content:
        return ""
    # 移除图片
    text = re.sub(r'!\[.*?\]\(.*?\)', '', content)
    # 移除链接但保留文字
    text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', text)
    # 清理多余的换行和空格
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = text.strip()
    if len(text) > max_len:
        text = text[:max_len] + "..."
    return text

def format_summary(content, max_len=150):
    """从 content 中提取开头作为正文摘要"""
    if not content:
        return ""
    text = re.sub(r'!\[.*?\]\(.*?\)', '', content)
    text = re.sub(r'\*{1,3}', '', text)
    text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', text)
    text = re.sub(r'\n+', ' ', text)
    text = text.strip()
    if len(text) > max_len:
        text = text[:max_len] + "..."
    return text

def generate_report(date_str, reports):
    """生成 Markdown 格式日报"""
    if not reports:
        return f"# 📭 日报 ({date_str})\n\n当日暂无新闻。\n"

    # 统计信息
    sources = Counter(r.get("sourceSite", "未知") for r in reports)
    total_words = sum(r.get("wordCount", 0) for r in reports)
    # 如果是今天，用对象日期；否则用 date_str
    display_date = f"{date_str[:4]}-{date_str[4:6]}-{date_str[6:]}"

    lines = []
    lines.append(f"# 📰 每日资讯日报 — {display_date}\n")
    lines.append(f"> 共 **{len(reports)}** 篇 | 总字数 **{total_words:,}** | 来源分布：")
    source_line = "、".join([f"**{s}**({n}篇)" for s, n in sources.most_common()])
    lines.append(f"> {source_line}\n")
    lines.append("---\n")

    for i, r in enumerate(reports, 1):
        title = r.get("title", "无标题")
        source_site = r.get("sourceSite", "未知来源")
        source_url = r.get("sourceUrl", "")
        created_at = r.get("createdAt", "")
        tags = r.get("tags", [])
        word_count = r.get("wordCount", 0)
        summary = r.get("summary", "")
        content = r.get("content", "")

        # 标题行
        title_line = f"### {i}. {title}"
        if source_url:
            title_line = f"### {i}. [{title}]({source_url})"
        lines.append(title_line)

        # 元信息
        meta_parts = [f"📅 {created_at}", f"🏷️ {' '.join(tags[:3])}" if tags else "", f"📝 {word_count}字"]
        meta_str = " | ".join(p for p in meta_parts if p)
        lines.append(f"> `{source_site}` | {meta_str}\n")

        # 摘要
        if summary:
            # 清理 summary（它通常包含一堆逗号分隔的标签）
            summary_clean = summary.split(",")[0] if "," in summary else summary
            lines.append(f"> 💡 {summary_clean}\n")
        elif content:
            excerpt = format_summary(content)
            lines.append(f"> 💡 {excerpt}\n")

        lines.append("")

    # 尾部统计
    lines.append("---\n")
    lines.append(f"*📊 日报摘要：{len(reports)} 篇新闻，来自 {len(sources)} 个资讯源*\n")
    lines.append(f"*🤖 由 CozyWeb 自动生成*\n")

    return "\n".join(lines)

def save_report(date_str, report_md):
    """将 Markdown 日报写入 daily-reports 目录"""
    filename = f"DR-{date_str}-report.md"
    filepath = os.path.join(REPORTS_DIR, filename)
    with open(filepath, "w", encoding="utf-8") as f:
        f.write(report_md)
    return filepath

def main():
    date_str = get_target_date(sys.argv)
    reports = load_reports(date_str)
    report_md = generate_report(date_str, reports)
    # 写入文件到 daily-reports 目录
    saved_path = save_report(date_str, report_md)
    print(report_md)
    print(f"\n\n---\n💾 日报已保存至: {saved_path}")

if __name__ == "__main__":
    main()
