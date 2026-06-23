"""Shared helpers for daily_report crawler records."""

from __future__ import annotations

import hashlib
import html
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse, urlunparse
from urllib.request import Request, urlopen


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def default_db_path() -> Path:
    return project_root() / "src" / "crawler" / "data" / "daily_report.sqlite3"


def build_report_code(create_date: str, category_id: int, source_key: str) -> str:
    date_part = create_date[:10].replace("-", "")
    digest = hashlib.sha256(source_key.encode("utf-8")).hexdigest()[:8].upper()
    return f"DR-{date_part}-C{category_id}-{digest}"


def default_cover_dir(project_root: Path) -> Path:
    return project_root / "assets" / "images" / "daily-reports"


def cover_public_path(path: Path, project_root: Path) -> str:
    return "/" + path.relative_to(project_root).as_posix()


def extension_from_url(url: str, content_type: str = "") -> str:
    suffix = Path(urlparse(url).path).suffix.lower()
    if suffix in {".jpg", ".jpeg", ".png", ".webp", ".gif"}:
        return suffix
    content_type = content_type.lower()
    if "webp" in content_type:
        return ".webp"
    if "png" in content_type:
        return ".png"
    if "gif" in content_type:
        return ".gif"
    return ".jpg"


def quote_url(url: str) -> str:
    parsed = urlparse(url)
    return urlunparse(
        (
            parsed.scheme,
            parsed.netloc,
            quote(parsed.path, safe="/%:@"),
            parsed.params,
            quote(parsed.query, safe="=&?/%:@,+"),
            parsed.fragment,
        )
    )


def download_cover_image(
    url: str,
    report_code: str,
    project_root: Path,
    *,
    referer: str = "",
    timeout: int = 20,
) -> str:
    if not url or url.startswith("/assets/"):
        return url

    headers = {
        "User-Agent": (
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
            "Chrome/120.0 Safari/537.36"
        ),
        "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
    }
    if referer:
        headers["Referer"] = referer

    request = Request(quote_url(url), headers=headers)
    try:
        with urlopen(request, timeout=timeout) as response:
            content_type = response.headers.get("Content-Type", "")
            body = response.read()
    except (HTTPError, URLError, TimeoutError) as exc:
        raise RuntimeError(f"Download cover failed: {url} ({exc})") from exc

    if not body:
        raise RuntimeError(f"Download cover failed: {url} (empty response)")

    cover_dir = default_cover_dir(project_root)
    cover_dir.mkdir(parents=True, exist_ok=True)
    target = cover_dir / f"{report_code}{extension_from_url(url, content_type)}"
    target.write_bytes(body)
    target.chmod(0o644)
    return cover_public_path(target, project_root)


class MarkdownExtractor(HTMLParser):
    HEADING_TAGS = {"h1": "#", "h2": "##", "h3": "###", "h4": "####", "h5": "#####", "h6": "######"}
    BLOCK_TAGS = {"article", "section", "main", "header", "footer", "p", "div"}
    SKIP_TAGS = {"script", "style", "noscript", "svg"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.link_stack: list[dict[str, str | list[str]]] = []
        self.skip_depth = 0
        self.in_pre = False
        self.in_blockquote = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {name.lower(): value or "" for name, value in attrs}
        if tag in self.SKIP_TAGS:
            self.skip_depth += 1
            return
        if self.skip_depth:
            return
        if tag in self.HEADING_TAGS:
            self._blank_line()
            self.parts.append(f"{self.HEADING_TAGS[tag]} ")
        elif tag in self.BLOCK_TAGS:
            self._blank_line()
        elif tag == "br":
            self.parts.append("\n")
        elif tag == "li":
            self._line_start()
            self.parts.append("- ")
        elif tag == "blockquote":
            self.in_blockquote += 1
            self._blank_line()
        elif tag == "a":
            self.link_stack.append({"href": attr_map.get("href", ""), "text": []})
        elif tag == "img":
            src = attr_map.get("src", "").strip()
            if src:
                alt = attr_map.get("alt", "").strip()
                self._blank_line()
                self.parts.append(f"![{alt}]({src})")
                self._blank_line()
        elif tag == "pre":
            self._blank_line()
            self.parts.append("```\n")
            self.in_pre = True
        elif tag == "code" and not self.in_pre:
            self.parts.append("`")
        elif tag in {"strong", "b"}:
            self.parts.append("**")
        elif tag in {"em", "i"}:
            self.parts.append("*")
        elif tag in {"th", "td"}:
            self.parts.append("| ")
        elif tag == "tr":
            self._line_start()

    def handle_endtag(self, tag: str) -> None:
        if tag in self.SKIP_TAGS and self.skip_depth:
            self.skip_depth -= 1
            return
        if self.skip_depth:
            return
        if tag in self.HEADING_TAGS or tag in self.BLOCK_TAGS or tag == "li":
            self._blank_line()
        elif tag == "blockquote":
            self.in_blockquote = max(0, self.in_blockquote - 1)
            self._blank_line()
        elif tag == "a":
            link = self.link_stack.pop() if self.link_stack else {"href": "", "text": []}
            href = str(link.get("href") or "").strip()
            text = "".join(link.get("text") or []).strip()
            if href:
                self.parts.append(f"[{text}]({href})")
            else:
                self.parts.append(text)
        elif tag == "pre":
            if not self.parts or not self.parts[-1].endswith("\n"):
                self.parts.append("\n")
            self.parts.append("```")
            self.in_pre = False
            self._blank_line()
        elif tag == "code" and not self.in_pre:
            self.parts.append("`")
        elif tag in {"strong", "b"}:
            self.parts.append("**")
        elif tag in {"em", "i"}:
            self.parts.append("*")
        elif tag in {"th", "td"}:
            self.parts.append(" ")
        elif tag == "tr":
            self.parts.append("|\n")

    def handle_data(self, data: str) -> None:
        if self.skip_depth:
            return
        if self.in_pre:
            self.parts.append(data)
            return
        text = re.sub(r"\s+", " ", data)
        if not text.strip():
            return
        if self.link_stack:
            text_parts = self.link_stack[-1]["text"]
            if isinstance(text_parts, list):
                text_parts.append(text.strip())
            return
        if self.in_blockquote and (not self.parts or self.parts[-1].endswith("\n")):
            self.parts.append("> ")
        self.parts.append(text.strip())

    def text(self) -> str:
        value = "".join(self.parts)
        value = re.sub(r"[ \t]+\n", "\n", value)
        value = re.sub(r"\n{3,}", "\n\n", value)
        value = re.sub(r" ?\| \|?", " | ", value)
        return value.strip()

    def _line_start(self) -> None:
        if self.parts and not self.parts[-1].endswith("\n"):
            self.parts.append("\n")

    def _blank_line(self) -> None:
        if not self.parts:
            return
        current = "".join(self.parts[-2:])
        if current.endswith("\n\n"):
            return
        if current.endswith("\n"):
            self.parts.append("\n")
        else:
            self.parts.append("\n\n")


def html_to_markdown(fragment: str) -> str:
    parser = MarkdownExtractor()
    parser.feed(html.unescape(fragment or ""))
    return parser.text()
