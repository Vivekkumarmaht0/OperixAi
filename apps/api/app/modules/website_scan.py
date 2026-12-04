"""Advance one durable batch of a workspace website scan."""

import asyncio
import gzip
import http.client
import re
import zlib
from dataclasses import dataclass, field
from html.parser import HTMLParser
from io import BytesIO
from typing import Literal
from urllib.parse import urlsplit, urlunsplit
from uuid import UUID
from xml.etree import ElementTree

from fastapi import Request
from sqlalchemy import text

from app.core.errors import Problem, inaccessible
from app.db.session import Access
from app.modules import knowledge, website_crawl
from app.modules.billing.service import workspace_lock

BATCH_SIZE = 4
MAX_SITEMAP_BYTES = 10_000_000
Kind = Literal["page", "robots", "sitemap"]


@dataclass(frozen=True)
class Discovery:
    links: list[tuple[str, Kind]] = field(default_factory=list)
    page: website_crawl.Page | None = None
    error: str | None = None


class PageLinks(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.hrefs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "a":
            self.hrefs.extend(value for name, value in attrs if name == "href" and value)


def discovered_url(root: str, base: str, value: str) -> str | None:
    absolute = website_crawl.normalize(base, value)
    if not absolute or len(absolute) > 2083:
        return None
    return website_crawl.normalize(root, absolute)


async def discover(root: str, url: str, kind: Kind) -> Discovery:
    try:
        async with asyncio.timeout(22):
            if kind == "robots":
                address = await knowledge.public_https(url)
                hostname = urlsplit(url).hostname or ""
                code, _, body = await asyncio.to_thread(
                    knowledge.pinned_get, hostname, address, "/robots.txt", 200_000
                )
                links: list[tuple[str, Kind]] = []
                if code == 200 and len(body) <= 200_000:
                    for value in re.findall(rb"(?im)^\s*Sitemap:\s*(\S+)", body):
                        link = discovered_url(root, url, value.decode("utf-8", errors="replace"))
                        if link:
                            links.append((link, "sitemap"))
                return Discovery(links)
            if kind == "sitemap":
                code, _, body = await knowledge.fetch_public_resource(url, MAX_SITEMAP_BYTES)
                if code != 200:
                    return Discovery()
                if body.startswith(b"\x1f\x8b"):
                    with gzip.GzipFile(fileobj=BytesIO(body)) as compressed:
                        body = compressed.read(MAX_SITEMAP_BYTES + 1)
                if len(body) > MAX_SITEMAP_BYTES or b"\x00" in body:
                    return Discovery()
                markup = body.decode("utf-8-sig")
                upper = markup.upper()
                if "<!DOCTYPE" in upper or "<!ENTITY" in upper:
                    return Discovery()
                tree = ElementTree.fromstring(markup)
                tag = tree.tag.rsplit("}", 1)[-1]
                if tag not in {"sitemapindex", "urlset"}:
                    return Discovery()
                target_kind: Kind = "sitemap" if tag == "sitemapindex" else "page"
                targets: list[tuple[str, Kind]] = []
                for item in tree:
                    for child in item:
                        if child.tag.rsplit("}", 1)[-1] == "loc" and child.text:
                            target = discovered_url(root, url, child.text)
                            if target:
                                targets.append((target, target_kind))
                return Discovery(targets)
            markup = await knowledge.fetch_public_page(url)
            page_links: list[tuple[str, Kind]] = []
            parser = PageLinks()
            parser.feed(markup)
            parser.close()
            for href in parser.hrefs:
                link = discovered_url(root, url, href)
                if link:
                    # Sitemaps can declare query URLs explicitly. Link discovery skips
                    # query variants so calendars and filters cannot grow the queue forever.
                    parsed = urlsplit(link)
                    if not parsed.query:
                        page_links.append((link, "page"))
            page = website_crawl.describe(url, markup)
            if not page.content.strip():
                return Discovery(page_links, error="empty_content")
            return Discovery(page_links, page=page)
    except Problem as error:
        return Discovery(error=error.code)
    except (
        TimeoutError,
        OSError,
        EOFError,
        ValueError,
        http.client.HTTPException,
        ElementTree.ParseError,
        zlib.error,
    ):
        return Discovery(error="website_unavailable")


async def scan_batch(
    body: knowledge.CrawlInput, key: UUID, access: Access, request: Request
) -> knowledge.CrawlRun:
    root = website_crawl.normalize(str(body.url), str(body.url))
    if not root:
        raise Problem(422, "unsafe_url", "Use a public HTTPS website address on port 443.")
    if body.share_sources and access.role != "owner":
        raise Problem(
            403, "owner_required", "Only the owner can share sources with website agents."
        )
    params = {"w": access.workspace_id, "id": key}
    if not body.batch:
        exists = await access.session.scalar(
            text("SELECT id FROM operix.website_crawls WHERE workspace_id=:w AND id=:id"),
            params,
        )
        if not exists:
            await knowledge.public_https(root)
            inserted = await access.session.scalar(
                text("""INSERT INTO operix.website_crawls
                    (workspace_id,id,root_url,status,created_by,batch,share_sources)
                    VALUES(:w,:id,:root,'processing',:actor,1,:share)
                    ON CONFLICT DO NOTHING RETURNING id"""),
                {**params, "root": root, "actor": access.identity.id, "share": body.share_sources},
            )
            if inserted:
                parsed = urlsplit(root)
                await enqueue(
                    access,
                    params,
                    [
                        (urlunsplit(parsed._replace(path="/robots.txt", query="")), "robots"),
                        (urlunsplit(parsed._replace(path="/sitemap.xml", query="")), "sitemap"),
                        (root, "page"),
                        (urlunsplit(parsed._replace(path="/", query="")), "page"),
                    ],
                )
    row = (
        (
            await access.session.execute(
                text("""SELECT root_url,requested_limit,status,created_by,batch,share_sources
                FROM operix.website_crawls WHERE workspace_id=:w AND id=:id FOR UPDATE"""),
                params,
            )
        )
        .mappings()
        .first()
    )
    if not row or row["created_by"] != access.identity.id:
        raise inaccessible()
    if (
        row["root_url"] != root
        or row["requested_limit"] is not None
        or row["share_sources"] != body.share_sources
    ):
        raise Problem(409, "crawl_conflict", "This request ID belongs to another scan.")
    if row["status"] != "processing" or row["batch"] != body.batch:
        return await knowledge.crawl_detail(access, key)

    queue = (
        await access.session.execute(
            text("""SELECT url,kind FROM operix.website_crawl_queue
                WHERE workspace_id=:w AND crawl_id=:id AND NOT processed
                ORDER BY position LIMIT :size"""),
            {**params, "size": BATCH_SIZE},
        )
    ).all()
    results = await asyncio.gather(*(discover(root, item.url, item.kind) for item in queue))
    await workspace_lock(access)

    accepted: list[website_crawl.Page] = []
    skipped: list[tuple[str, str]] = []
    seen_content: set[str] = set()
    readable = 0
    for item, result in zip(queue, results, strict=True):
        await enqueue(access, params, result.links)
        if result.page:
            readable += 1
            checksum = knowledge.digest(" ".join(knowledge.chunks(result.page.content)))
            duplicate = checksum in seen_content or await access.session.scalar(
                text("""SELECT EXISTS(SELECT 1 FROM operix.crawled_pages
                    WHERE workspace_id=:w AND crawl_id=:id AND content_sha256=:hash)"""),
                {**params, "hash": checksum},
            )
            if duplicate:
                skipped.append((item.url, "duplicate_content"))
            else:
                seen_content.add(checksum)
                accepted.append(result.page)
        elif item.kind == "page":
            skipped.append((item.url, result.error or "website_unavailable"))
        await access.session.execute(
            text("""UPDATE operix.website_crawl_queue SET processed=true
                    WHERE workspace_id=:w AND crawl_id=:id AND url=:url AND kind=:kind"""),
            {**params, "url": item.url, "kind": item.kind},
        )

    indexed = await knowledge.store_crawl_pages(
        access,
        request,
        key,
        accepted,
        skipped,
        share_sources=body.share_sources,
    )
    await access.session.execute(
        text("""UPDATE operix.website_crawls
            SET batch=batch+1, readable_pages=readable_pages+:readable, pages_indexed=pages_indexed+:indexed
            WHERE workspace_id=:w AND id=:id"""),
        {**params, "readable": readable, "indexed": indexed},
    )
    pending = await access.session.scalar(
        text("""SELECT EXISTS(SELECT 1 FROM operix.website_crawl_queue
            WHERE workspace_id=:w AND crawl_id=:id AND NOT processed)"""),
        params,
    )
    if not pending:
        await access.session.execute(
            text("""UPDATE operix.website_crawls
                SET status=CASE WHEN readable_pages>0 THEN 'completed' ELSE 'failed' END,
                    error_code=CASE WHEN readable_pages=0 THEN 'no_readable_pages' END,
                    finished_at=now()
                WHERE workspace_id=:w AND id=:id"""),
            params,
        )
        await access.session.execute(
            text("DELETE FROM operix.website_crawl_queue WHERE workspace_id=:w AND crawl_id=:id"),
            params,
        )
    return await knowledge.crawl_detail(access, key)


async def enqueue(access: Access, params: dict[str, UUID], links: list[tuple[str, Kind]]) -> None:
    if links:
        await access.session.execute(
            text("""INSERT INTO operix.website_crawl_queue(workspace_id,crawl_id,url,kind)
                SELECT :w,:id,url,kind
                FROM unnest(CAST(:urls AS text[]),CAST(:kinds AS text[])) AS target(url,kind)
                ON CONFLICT DO NOTHING"""),
            {**params, "urls": [url for url, _ in links], "kinds": [kind for _, kind in links]},
        )
