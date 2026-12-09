import hashlib
import hmac
import html
import json
import re
import sqlite3
import subprocess
from datetime import datetime
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

ORIGIN = "https://rss.cozyweb.cloud"
DATABASE = Path("/opt/homelab/data/typecho/site/usr/typecho.db")

def query(sql):
    return subprocess.check_output(
        ["/usr/bin/docker", "exec", "miniflux-db", "psql", "-XqAt",
         "-v", "ON_ERROR_STOP=1", "-U", "miniflux", "-d", "miniflux", "-c", sql],
        text=True, timeout=10, stderr=subprocess.DEVNULL).strip()

def authorized(value):
    cookie = SimpleCookie(value)
    session = cookie.get("MinifluxSessionID")
    if not session:
        return False
    match = re.fullmatch(r"([A-Za-z0-9_-]{16,128})\.([A-Za-z0-9_-]{16,128})", session.value)
    if not match:
        return False
    identifier, secret = match.groups()
    digest = query(f"""SELECT encode(s.secret_hash,'hex') FROM web_sessions s
        JOIN users u ON u.id=s.user_id WHERE u.username='cozy' AND s.id='{identifier}'
        AND s.created_at > now() - interval '30 days'""")
    return hmac.compare_digest(digest, hashlib.sha256(secret.encode()).hexdigest())

def article(day):
    rows = json.loads(query(f"""SELECT coalesce(json_agg(x), '[]') FROM (
        SELECT e.title,e.url,f.title AS source FROM entries e
        JOIN cozyweb_star_events s ON s.entry_id=e.id JOIN feeds f ON f.id=e.feed_id
        JOIN users u ON u.id=e.user_id WHERE u.username='cozy' AND e.starred
        AND e.status <> 'removed'
        AND (s.starred_at AT TIME ZONE 'Asia/Shanghai')::date = DATE '{day}'
        ORDER BY f.title,s.starred_at,e.id) x"""))
    groups = {}
    for row in rows:
        url = row["url"]
        title = (row["title"] or "").strip() or "阅读原文"
        source = (row["source"] or "").strip() or "其他来源"
        if not url or any(ord(char) <= 32 for char in url):
            continue
        try:
            parsed = urlsplit(url)
            if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username is not None:
                continue
        except ValueError:
            continue
        groups.setdefault(source, []).append(
            f'<li><a rel="nofollow" href="{html.escape(url, quote=True)}">{html.escape(title)}</a></li>')
    return "".join(f"<h2>{html.escape(source)}</h2><ul>{''.join(items)}</ul>"
                   for source, items in groups.items())

def publish():
    day = datetime.now(ZoneInfo("Asia/Shanghai")).date().isoformat()
    slug = f"cozy-reading-diary-{day}"
    with sqlite3.connect(f"file:{DATABASE}?mode=ro", uri=True, timeout=10) as db:
        existing = db.execute("SELECT cid,status FROM typecho_contents WHERE slug=?", (slug,)).fetchone()
        if existing:
            return existing[0] if existing[1] == "publish" else None
    body = article(day)
    with sqlite3.connect(f"file:{DATABASE}?mode=rw", uri=True, timeout=10) as db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("SELECT cid,status FROM typecho_contents WHERE slug=?", (slug,)).fetchone()
        if existing:
            return existing[0] if existing[1] == "publish" else None
        if not body:
            return None
        author, = db.execute("SELECT uid FROM typecho_users WHERE screenName=? OR name=?", ("cozy","cozy")).fetchall()
        category, = db.execute("SELECT mid FROM typecho_metas WHERE type='category' AND slug='reading-diary'").fetchall()
        cid = db.execute("""INSERT INTO typecho_contents
            (title,slug,text,created,modified,authorId,type,status,allowFeed)
            VALUES (?,?,?,unixepoch(),unixepoch(),?,'post','publish',1)""",
            (f"cozy的阅读日记｜{day}",slug,body,author[0])).lastrowid
        db.execute("INSERT INTO typecho_relationships VALUES (?,?)", (cid,category[0]))
        db.execute("UPDATE typecho_metas SET count=count+1 WHERE mid=?", category)
        return cid

class Handler(BaseHTTPRequestHandler):
    def respond(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/cozy-reading-diary/publish":
            return self.respond(404, {})
        if self.headers.get("Origin") != ORIGIN or self.headers.get_content_type() != "application/json":
            return self.respond(403, {})
        try:
            if not authorized(self.headers.get("Cookie", "")):
                return self.respond(401, {})
            cid = publish()
            return self.respond(200, {"url": f"https://cozyweb.cloud/index.php/archives/{cid}/"}) if cid else self.respond(422, {})
        except (ValueError, sqlite3.Error, subprocess.SubprocessError, OSError):
            return self.respond(503, {})

if __name__ == "__main__":
    HTTPServer(("172.27.0.1", 18769), Handler).serve_forever()
