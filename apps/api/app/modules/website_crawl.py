"""Bounded discovery of public pages on one HTTPS business host."""

import asyncio
import html
import re
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit, urlunsplit
from xml.etree import ElementTree

from app.core.errors import Problem
from app.modules import knowledge

MAX_SITEMAP_BYTES = 200_000
MAX_CANDIDATES = 200


@dataclass(frozen=True)
class Page:
    url: str
    title: str
    content: str
    headings: list[str]
    category: str


def normalize(root: str, candidate: str) -> str | None:
    try:
        value = urljoin(root, html.unescape(candidate.strip()))
        base = urlsplit(root)
        parsed = urlsplit(value)
        valid = (
            parsed.scheme == "https"
            and parsed.hostname == base.hostname
            and parsed.port in (None, 443)
            and not parsed.username
            and not parsed.password
        )
    except ValueError:
        return None
    if not valid:
        return None
    return urlunsplit(("https", base.netloc.lower(), parsed.path or "/", parsed.query, ""))


def describe(url: str, markup: str) -> Page:
    title_match = re.search(r"<title[^>]*>(.*?)</title\s*>", markup, flags=re.I | re.S)
    headings = [
        knowledge.plain_text(value).strip()[:160]
        for value in re.findall(r"<h[1-3][^>]*>(.*?)</h[1-3]\s*>", markup, flags=re.I | re.S)
    ]
    title = knowledge.plain_text(title_match.group(1)).strip() if title_match else ""
    path = urlsplit(url).path.lower()
    category = next(
        (
            part
            for part in ("product", "service", "faq", "policy", "contact", "about")
            if part in path
        ),
        "other",
    )
    return Page(
        url,
        (title or headings[0] if headings else title or url)[:160],
        knowledge.plain_text(markup),
        [item for item in headings if item][:20],
        category,
    )


async def sitemap_urls(root: str) -> list[str]:
    parsed = urlsplit(root)
    hostname = parsed.hostname or ""
    address = await knowledge.public_https(root)
    try:
        status, _, body = await asyncio.to_thread(
            knowledge.pinned_get, hostname, address, "/robots.txt", MAX_SITEMAP_BYTES
        )
    except (OSError, ValueError):
        return []
    sitemap_paths = ["/sitemap.xml"]
    if status == 200 and len(body) <= MAX_SITEMAP_BYTES:
        for match in re.findall(rb"(?im)^\s*Sitemap:\s*(\S+)", body):
            target = normalize(root, match.decode("utf-8", errors="replace"))
            if target and target not in sitemap_paths:
                sitemap_paths.insert(0, target)
    discovered: list[str] = []
    for target in sitemap_paths[:3]:
        path = urlsplit(target).path if target.startswith("https://") else target
        try:
            code, _, xml = await asyncio.to_thread(
                knowledge.pinned_get, hostname, address, path, MAX_SITEMAP_BYTES
            )
            if code != 200 or len(xml) > MAX_SITEMAP_BYTES:
                continue
            if b"<!DOCTYPE" in xml.upper() or b"<!ENTITY" in xml.upper():
                continue
            tree = ElementTree.fromstring(xml)
        except (OSError, ValueError, ElementTree.ParseError):
            continue
        for node in tree.iter():
            if node.tag.rsplit("}", 1)[-1] == "loc" and node.text:
                url = normalize(root, node.text)
                if url and url not in discovered:
                    discovered.append(url)
                if len(discovered) >= MAX_CANDIDATES:
                    return discovered
    return discovered


async def collect(root: str, page_limit: int) -> tuple[list[Page], list[tuple[str, str]]]:
    """Crawl only the submitted host; each page fetch repeats pinned DNS and robots checks."""
    first = normalize(root, root)
    if not first:
        raise Problem(422, "unsafe_url", "Use a public HTTPS website address.")
    candidates = [first]
    candidates.extend(await sitemap_urls(first))
    seen_urls: set[str] = set()
    seen_content: set[str] = set()
    pages: list[Page] = []
    skipped: list[tuple[str, str]] = []
    index = 0
    while index < len(candidates) and index < min(MAX_CANDIDATES, page_limit + 10):
        url = candidates[index]
        index += 1
        if len(pages) >= page_limit:
            break
        if url in seen_urls:
            continue
        seen_urls.add(url)
        try:
            markup = await knowledge.fetch_public_page(url)
        except Problem as error:
            skipped.append((url, error.code))
            continue
        page = describe(url, markup)
        if not page.content.strip():
            skipped.append((url, "empty_content"))
            continue
        checksum = knowledge.digest(" ".join(knowledge.chunks(page.content)))
        if checksum in seen_content:
            skipped.append((url, "duplicate_content"))
            continue
        seen_content.add(checksum)
        pages.append(page)
        if url == first:
            for href in re.findall(r"<a\b[^>]*\bhref=[\"']([^\"']+)", markup, flags=re.I):
                link = normalize(first, href)
                if link and link not in candidates and len(candidates) < MAX_CANDIDATES:
                    candidates.append(link)
    return pages, skipped
