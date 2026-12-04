"""Safe, tenant-scoped knowledge ingestion and retrieval for the workspace."""

from __future__ import annotations

import asyncio
import base64
import binascii
import hashlib
import html
import http.client
import ipaddress
import json
import re
import socket
import ssl
import zipfile
from io import BytesIO
from typing import TYPE_CHECKING, Any, Literal
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser
from uuid import UUID, uuid4
from xml.etree import ElementTree

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, model_validator
from sqlalchemy import text

from app.core.errors import Problem, inaccessible
from app.db.session import Access
from app.modules.billing.service import require_feature, workspace_lock
from app.modules.workspaces.routes import RetryKey, Scoped
from app.modules.workspaces.service import audit

if TYPE_CHECKING:
    from app.modules.website_crawl import Page

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/knowledge")
Kind = Literal["file", "website", "faq", "product", "policy"]
MAX_FILE = 1_000_000


class SourceInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Kind
    title: str = Field(min_length=1, max_length=160)
    content: str = Field(min_length=1, max_length=1_000_000)
    source_url: str | None = None
    agent_visible: bool = False

    @model_validator(mode="after")
    def url_matches_kind(self) -> "SourceInput":
        if self.kind == "website" and not self.source_url:
            raise ValueError("A website address is required")
        if self.kind != "website" and self.source_url:
            raise ValueError("Only website sources may include an address")
        return self


class FileInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=160)
    filename: str = Field(min_length=1, max_length=180)
    content_base64: str = Field(min_length=1, max_length=1_400_000)
    agent_visible: bool = False


class WebsiteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: HttpUrl
    title: str | None = Field(default=None, max_length=160)
    agent_visible: bool = False


class CrawlInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: HttpUrl
    page_limit: int | None = Field(default=None, ge=1, le=10)
    batch: int = Field(default=0, ge=0, le=2_147_483_646)
    share_sources: bool = False


class CrawledPage(BaseModel):
    url: str
    source_id: UUID | None
    title: str | None
    headings: list[str]
    category: str
    status: Literal["indexed", "duplicate", "failed"]
    error_code: str | None


class CrawlRun(BaseModel):
    id: UUID
    root_url: str
    requested_limit: int | None
    batch: int
    can_resume: bool
    share_sources: bool
    pages_checked: int
    status: Literal["processing", "completed", "failed"]
    pages_indexed: int
    error_code: str | None
    started_at: str
    finished_at: str | None
    pages: list[CrawledPage]


class KnowledgeSource(BaseModel):
    id: UUID
    kind: Kind
    title: str
    source_url: str | None
    agent_visible: bool
    byte_size: int
    state: Literal["ready", "failed"]
    error_code: str | None
    revision: int
    chunks: int
    updated_at: str


class KnowledgeDetail(KnowledgeSource):
    content: str


class KnowledgeTest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


class VisibilityInput(BaseModel):
    agent_visible: bool


class KnowledgeAnswer(BaseModel):
    answer: str
    source_ids: list[UUID]
    source_titles: list[str]
    grounded: bool


async def search_chunks(
    access: Access, question: str, limit: int = 3, public_only: bool = False
) -> list[dict[str, Any]]:
    """Return bounded excerpts from only this workspace's current indexed sources."""
    terms = [term.lower() for term in re.findall(r"[\w-]{3,}", question)][:12]
    if not terms:
        return []
    rows = await access.session.execute(
        text("""SELECT k.id,k.title,c.content FROM operix.knowledge_chunks c
            JOIN operix.knowledge_sources k ON k.workspace_id=c.workspace_id AND k.id=c.source_id
            WHERE c.workspace_id=:workspace AND k.state='ready'
                AND (NOT :public_only OR k.agent_visible)
            ORDER BY k.updated_at DESC,c.ordinal LIMIT 500"""),
        {"workspace": access.workspace_id, "public_only": public_only},
    )
    matches = [
        {"source_id": str(row.id), "title": row.title, "excerpt": row.content[:1200]}
        for row in rows
        if any(term in row.content.lower() for term in terms)
    ]
    return matches[:limit]


async def permit(access: Access, request: Request) -> None:
    if access.role not in {"owner", "manager"}:
        raise Problem(403, "role_required", "Your role does not include knowledge management.")
    await require_feature(access, request.app.state.config, "agents")


def digest(value: str | bytes) -> str:
    return hashlib.sha256(value.encode() if isinstance(value, str) else value).hexdigest()


def chunks(content: str) -> list[str]:
    cleaned = re.sub(r"\s+", " ", content).strip()
    if not cleaned:
        raise Problem(422, "empty_content", "No readable text was found in this source.")
    return [cleaned[index : index + 1800] for index in range(0, len(cleaned), 1800)]


def plain_text(value: str) -> str:
    value = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1\s*>", " ", value, flags=re.I | re.S)
    return html.unescape(re.sub(r"<[^>]+>", " ", value))


def extract_file(filename: str, raw: bytes) -> str:
    if len(raw) > MAX_FILE:
        raise Problem(413, "file_too_large", "Files must be 1 MB or smaller for this preview.")
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix in {"txt", "csv", "md"}:
        try:
            return raw.decode("utf-8-sig", errors="strict")
        except UnicodeDecodeError as exc:
            raise Problem(
                422, "invalid_text_file", "The file must contain readable UTF-8 text."
            ) from exc
    if suffix in {"docx", "xlsx"}:
        try:
            archive = zipfile.ZipFile(BytesIO(raw))
            names = archive.namelist()
            if len(names) > 250 or sum(item.file_size for item in archive.infolist()) > 8_000_000:
                raise Problem(
                    422, "unsafe_archive", "The office file is too complex to index safely."
                )
            targets = [
                name
                for name in names
                if name.endswith(".xml")
                and ("word/" in name or "worksheets/" in name or "sharedStrings" in name)
            ]
            texts: list[str] = []
            for name in targets:
                root = ElementTree.fromstring(archive.read(name))
                texts.extend(
                    node.text or ""
                    for node in root.iter()
                    if node.tag.endswith("}t") or node.tag.endswith("}v")
                )
            return " ".join(texts)
        except (zipfile.BadZipFile, ElementTree.ParseError, KeyError, RuntimeError) as exc:
            raise Problem(
                422, "invalid_office_file", "The office file could not be read safely."
            ) from exc
    if suffix == "pdf":
        if not raw.startswith(b"%PDF-"):
            raise Problem(422, "invalid_pdf", "The uploaded file is not a valid PDF.")
        # Deliberately bounded fallback: no executable PDF features are processed.
        decoded = raw.decode("latin-1", errors="ignore")
        text_values = re.findall(r"\(([^()]*)\)\s*Tj", decoded)
        return " ".join(text_values)
    raise Problem(
        422, "unsupported_file", "Use PDF, Word, CSV, Excel, Markdown or plain text files."
    )


async def source_row(access: Access, source_id: UUID) -> dict[str, Any]:
    row = (
        (
            await access.session.execute(
                text(
                    "SELECT * FROM operix.knowledge_sources WHERE workspace_id=:workspace AND id=:id"
                ),
                {"workspace": access.workspace_id, "id": source_id},
            )
        )
        .mappings()
        .first()
    )
    if not row:
        raise inaccessible()
    return dict(row)


async def save(
    access: Access, item: SourceInput, key: UUID, request: Request, existing: UUID | None = None
) -> KnowledgeDetail:
    await workspace_lock(access)
    await permit(access, request)
    if item.agent_visible and access.role != "owner":
        raise Problem(
            403, "owner_required", "Only the owner can share sources with website agents."
        )
    source_id = existing or key
    content = " ".join(chunks(item.content))
    values = {
        "workspace": access.workspace_id,
        "id": source_id,
        "kind": item.kind,
        "title": item.title,
        "url": item.source_url,
        "content": content,
        "hash": digest(content),
        "size": len(content.encode()),
        "actor": access.identity.id,
        "visible": item.agent_visible,
    }
    if existing is None:
        prior = await access.session.scalar(
            text(
                "SELECT id FROM operix.knowledge_sources WHERE workspace_id=:workspace AND id=:id"
            ),
            values,
        )
        if prior:
            return await detail(access, source_id)
        await access.session.execute(
            text(
                "INSERT INTO operix.knowledge_sources(workspace_id,id,kind,title,source_url,content,content_sha256,byte_size,state,created_by,agent_visible) VALUES(:workspace,:id,:kind,:title,:url,:content,:hash,:size,'ready',:actor,:visible)"
            ),
            values,
        )
        action = "knowledge.created"
    else:
        await source_row(access, source_id)
        await access.session.execute(
            text(
                "UPDATE operix.knowledge_sources SET kind=:kind,title=:title,source_url=:url,content=:content,content_sha256=:hash,byte_size=:size,agent_visible=:visible,state='ready',error_code=NULL,revision=revision+1,updated_at=now() WHERE workspace_id=:workspace AND id=:id"
            ),
            values,
        )
        await access.session.execute(
            text(
                "DELETE FROM operix.knowledge_chunks WHERE workspace_id=:workspace AND source_id=:id"
            ),
            values,
        )
        action = "knowledge.updated"
    for ordinal, part in enumerate(chunks(content)):
        await access.session.execute(
            text(
                "INSERT INTO operix.knowledge_chunks(workspace_id,source_id,ordinal,content,content_sha256) VALUES(:workspace,:id,:ordinal,:content,:hash)"
            ),
            {**values, "ordinal": ordinal, "content": part, "hash": digest(part)},
        )
    await audit(access, action, "knowledge", source_id, request.state.request_id)
    return await detail(access, source_id)


async def public_https(url: str) -> str:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise Problem(422, "unsafe_url", "Use a public HTTPS website address.")
    try:
        addresses = await asyncio.to_thread(
            socket.getaddrinfo, parsed.hostname, 443, type=socket.SOCK_STREAM
        )
    except socket.gaierror as exc:
        raise Problem(
            422, "website_unavailable", "The website address could not be resolved."
        ) from exc
    for address in addresses:
        if not ipaddress.ip_address(address[4][0]).is_global:
            raise Problem(422, "unsafe_url", "Private or local website addresses are not allowed.")
    return str(addresses[0][4][0])


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, hostname: str, address: str) -> None:
        self.tls_context = ssl.create_default_context()
        super().__init__(hostname, timeout=8, context=self.tls_context)
        self.address = address

    def connect(self) -> None:
        raw = socket.create_connection((self.address, 443), timeout=self.timeout)
        self.sock = self.tls_context.wrap_socket(raw, server_hostname=self.host)


def pinned_get(hostname: str, address: str, path: str, limit: int) -> tuple[int, str, bytes]:
    connection = PinnedHTTPSConnection(hostname, address)
    try:
        connection.request(
            "GET", path, headers={"User-Agent": "OperixKnowledgeBot/1.0", "Accept": "text/html"}
        )
        response = connection.getresponse()
        return response.status, response.getheader("content-type", ""), response.read(limit + 1)
    finally:
        connection.close()


async def fetch_public_resource(url: str, limit: int) -> tuple[int, str, bytes]:
    parsed = urlsplit(url)
    if parsed.port not in {None, 443}:
        raise Problem(422, "unsafe_url", "Website import requires HTTPS on port 443.")
    address = await public_https(url)
    hostname = parsed.hostname or ""
    try:
        robots_status, _, robots_body = await asyncio.to_thread(
            pinned_get, hostname, address, "/robots.txt", 200_000
        )
        if robots_status == 200 and len(robots_body) <= 200_000:
            rules = RobotFileParser()
            rules.parse(robots_body.decode("utf-8", errors="replace").splitlines())
            if not rules.can_fetch("OperixKnowledgeBot", url):
                raise Problem(
                    403, "robots_disallowed", "This website does not allow indexing this page."
                )
        elif robots_status != 404:
            raise Problem(
                422, "robots_unavailable", "The website access policy could not be checked."
            )
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        status, content_type, body = await asyncio.to_thread(
            pinned_get, hostname, address, path, limit
        )
    except (OSError, ssl.SSLError, http.client.HTTPException) as exc:
        raise Problem(422, "website_unavailable", "The website could not be imported.") from exc
    if len(body) > limit:
        raise Problem(413, "website_too_large", "The page is too large to import.")
    return status, content_type, body


async def fetch_public_page(url: str) -> str:
    status, content_type, body = await fetch_public_resource(url, MAX_FILE)
    if status != 200 or "text/html" not in content_type.lower():
        raise Problem(422, "website_unavailable", "The page must return public HTML successfully.")
    return body.decode("utf-8", errors="replace")


async def detail(access: Access, source_id: UUID) -> KnowledgeDetail:
    row = await source_row(access, source_id)
    count = await access.session.scalar(
        text(
            "SELECT count(*) FROM operix.knowledge_chunks WHERE workspace_id=:workspace AND source_id=:id"
        ),
        {"workspace": access.workspace_id, "id": source_id},
    )
    return KnowledgeDetail.model_validate(
        {**row, "chunks": int(count or 0), "updated_at": row["updated_at"].isoformat()}
    )


@router.get("", operation_id="listKnowledge")
async def list_knowledge(access: Scoped, request: Request) -> list[KnowledgeSource]:
    await permit(access, request)
    rows = await access.session.execute(
        text(
            "SELECT k.*,count(c.ordinal) AS chunks FROM operix.knowledge_sources k LEFT JOIN operix.knowledge_chunks c ON c.workspace_id=k.workspace_id AND c.source_id=k.id WHERE k.workspace_id=:workspace GROUP BY k.workspace_id,k.id ORDER BY k.updated_at DESC,k.id DESC"
        ),
        {"workspace": access.workspace_id},
    )
    return [
        KnowledgeSource.model_validate({**row, "updated_at": row["updated_at"].isoformat()})
        for row in rows.mappings()
    ]


async def crawl_detail(access: Access, crawl_id: UUID) -> CrawlRun:
    run = (
        (
            await access.session.execute(
                text("""SELECT r.*, (SELECT count(*) FROM operix.crawled_pages p
                    WHERE p.workspace_id=r.workspace_id AND p.crawl_id=r.id) AS pages_checked
                    FROM operix.website_crawls r WHERE workspace_id=:w AND id=:id"""),
                {"w": access.workspace_id, "id": crawl_id},
            )
        )
        .mappings()
        .first()
    )
    if not run:
        raise inaccessible()
    pages = (
        (
            await access.session.execute(
                text("""SELECT url,source_id,title,headings,category,status,error_code
                FROM operix.crawled_pages WHERE workspace_id=:w AND crawl_id=:id ORDER BY created_at DESC,url LIMIT 20"""),
                {"w": access.workspace_id, "id": crawl_id},
            )
        )
        .mappings()
        .all()
    )
    return CrawlRun.model_validate(
        {
            **run,
            "can_resume": run["requested_limit"] is None
            and run["status"] == "processing"
            and run["created_by"] == access.identity.id,
            "started_at": run["started_at"].isoformat(),
            "finished_at": run["finished_at"].isoformat() if run["finished_at"] else None,
            "pages": [CrawledPage.model_validate(page) for page in pages],
        }
    )


@router.get("/crawls", operation_id="listKnowledgeCrawls")
async def list_crawls(access: Scoped, request: Request) -> list[CrawlRun]:
    await permit(access, request)
    ids = (
        (
            await access.session.execute(
                text("""SELECT id FROM operix.website_crawls WHERE workspace_id=:w
                ORDER BY started_at DESC,id DESC LIMIT 20"""),
                {"w": access.workspace_id},
            )
        )
        .scalars()
        .all()
    )
    return [await crawl_detail(access, crawl_id) for crawl_id in ids]


@router.post("/crawl", operation_id="crawlKnowledgeWebsite")
async def crawl_website(
    body: CrawlInput, key: RetryKey, access: Scoped, request: Request
) -> CrawlRun:
    from app.modules import website_crawl

    await permit(access, request)
    if body.page_limit is None:
        from app.modules.website_scan import scan_batch

        return await scan_batch(body, key, access, request)
    existing = await access.session.scalar(
        text("SELECT id FROM operix.website_crawls WHERE workspace_id=:w AND id=:id"),
        {"w": access.workspace_id, "id": key},
    )
    if existing:
        result = await crawl_detail(access, key)
        if result.root_url != str(body.url) or result.requested_limit != body.page_limit:
            raise Problem(409, "crawl_conflict", "This request ID belongs to another scan.")
        return result
    url = str(body.url)
    # Validate before any outbound request. The crawler revalidates and pins each page fetch.
    await public_https(url)
    lease_key = f"knowledge:crawl:{access.workspace_id}"
    lease = str(uuid4())
    if not await request.app.state.redis.set(lease_key, lease, nx=True, ex=300):
        raise Problem(409, "crawl_busy", "A website scan is already running for this workspace.")
    try:
        pages, skipped = await website_crawl.collect(url, body.page_limit)
    finally:
        await request.app.state.redis.eval(
            "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
            1,
            lease_key,
            lease,
        )
    await workspace_lock(access)
    await access.session.execute(
        text("""INSERT INTO operix.website_crawls
            (workspace_id,id,root_url,requested_limit,status,created_by)
            VALUES(:w,:id,:url,:limit,'processing',:actor)"""),
        {
            "w": access.workspace_id,
            "id": key,
            "url": url,
            "limit": body.page_limit,
            "actor": access.identity.id,
        },
    )
    count = await store_crawl_pages(access, request, key, pages, skipped)
    await access.session.execute(
        text("""UPDATE operix.website_crawls SET status=:status,pages_indexed=:count,
            error_code=:error,finished_at=now() WHERE workspace_id=:w AND id=:id"""),
        {
            "w": access.workspace_id,
            "id": key,
            "count": count,
            "status": "completed" if pages else "failed",
            "error": None if pages else (skipped[0][1] if skipped else "no_pages"),
        },
    )
    return await crawl_detail(access, key)


async def store_crawl_pages(
    access: Access,
    request: Request,
    key: UUID,
    pages: list[Page],
    skipped: list[tuple[str, str]],
    share_sources: bool = False,
) -> int:
    count = 0
    for page in pages:
        checksum = digest(" ".join(chunks(page.content)))
        prior = (
            (
                await access.session.execute(
                    text("""SELECT id,content_sha256 FROM operix.knowledge_sources
                    WHERE workspace_id=:w AND kind='website' AND source_url=:url
                    ORDER BY updated_at DESC LIMIT 1"""),
                    {"w": access.workspace_id, "url": page.url},
                )
            )
            .mappings()
            .first()
        )
        if prior and prior["content_sha256"] == checksum:
            source_id = prior["id"]
            state = "duplicate"
        else:
            source_id = prior["id"] if prior else uuid4()
            await save(
                access,
                SourceInput(
                    kind="website",
                    title=page.title,
                    content=page.content,
                    source_url=page.url,
                    agent_visible=share_sources,
                ),
                source_id,
                request,
                source_id if prior else None,
            )
            state = "indexed"
            count += 1
        await access.session.execute(
            text("""INSERT INTO operix.crawled_pages
                (workspace_id,crawl_id,url,source_id,title,headings,category,content_sha256,status)
                VALUES(:w,:crawl,:url,:source,:title,CAST(:headings AS jsonb),:category,:hash,:state)"""),
            {
                "w": access.workspace_id,
                "crawl": key,
                "url": page.url,
                "source": source_id,
                "title": page.title,
                "headings": json.dumps(page.headings),
                "category": page.category,
                "hash": checksum,
                "state": state,
            },
        )
    for page_url, reason in skipped:
        page_state = "duplicate" if reason == "duplicate_content" else "failed"
        await access.session.execute(
            text("""INSERT INTO operix.crawled_pages
                (workspace_id,crawl_id,url,status,error_code)
                VALUES(:w,:crawl,:url,:state,:error)"""),
            {
                "w": access.workspace_id,
                "crawl": key,
                "url": page_url,
                "state": page_state,
                "error": reason,
            },
        )
    return count


@router.get("/{source_id}", operation_id="getKnowledge")
async def get_knowledge(source_id: UUID, access: Scoped, request: Request) -> KnowledgeDetail:
    await permit(access, request)
    return await detail(access, source_id)


@router.post("", status_code=201, operation_id="createKnowledge")
async def create_knowledge(
    body: SourceInput, key: RetryKey, access: Scoped, request: Request
) -> KnowledgeDetail:
    return await save(access, body, key, request)


@router.patch("/{source_id}", operation_id="updateKnowledge")
async def update_knowledge(
    source_id: UUID, body: SourceInput, access: Scoped, request: Request
) -> KnowledgeDetail:
    return await save(access, body, source_id, request, source_id)


@router.patch("/{source_id}/visibility", operation_id="setKnowledgeVisibility")
async def set_visibility(
    source_id: UUID, body: VisibilityInput, access: Scoped, request: Request
) -> KnowledgeDetail:
    await workspace_lock(access)
    await permit(access, request)
    if access.role != "owner":
        raise Problem(
            403, "owner_required", "Only the owner can share sources with website agents."
        )
    await source_row(access, source_id)
    await access.session.execute(
        text("""UPDATE operix.knowledge_sources SET agent_visible=:visible,updated_at=now()
            WHERE workspace_id=:workspace AND id=:id"""),
        {"workspace": access.workspace_id, "id": source_id, "visible": body.agent_visible},
    )
    await audit(
        access, "knowledge.visibility_changed", "knowledge", source_id, request.state.request_id
    )
    return await detail(access, source_id)


@router.post("/upload", status_code=201, operation_id="uploadKnowledge")
async def upload_knowledge(
    body: FileInput, key: RetryKey, access: Scoped, request: Request
) -> KnowledgeDetail:
    try:
        raw = base64.b64decode(body.content_base64, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise Problem(422, "invalid_upload", "The uploaded file could not be decoded.") from exc
    return await save(
        access,
        SourceInput(
            kind="file",
            title=body.title,
            content=extract_file(body.filename, raw),
            agent_visible=body.agent_visible,
        ),
        key,
        request,
    )


@router.post("/import", status_code=201, operation_id="importKnowledgeWebsite")
async def import_website(
    body: WebsiteInput, key: RetryKey, access: Scoped, request: Request
) -> KnowledgeDetail:
    url = str(body.url)
    content = await fetch_public_page(url)
    match = re.search(r"<title[^>]*>(.*?)</title>", content, flags=re.I | re.S)
    title = body.title or (plain_text(match.group(1)).strip() if match else url)
    return await save(
        access,
        SourceInput(
            kind="website",
            title=title[:160] or url,
            content=plain_text(content),
            source_url=url,
            agent_visible=body.agent_visible,
        ),
        key,
        request,
    )


@router.delete("/{source_id}", status_code=204, operation_id="deleteKnowledge")
async def delete_knowledge(source_id: UUID, access: Scoped, request: Request) -> None:
    await workspace_lock(access)
    await permit(access, request)
    await source_row(access, source_id)
    await audit(access, "knowledge.deleted", "knowledge", source_id, request.state.request_id)
    await access.session.execute(
        text("DELETE FROM operix.knowledge_sources WHERE workspace_id=:workspace AND id=:id"),
        {"workspace": access.workspace_id, "id": source_id},
    )


@router.post("/test", operation_id="testKnowledge")
async def test_knowledge(body: KnowledgeTest, access: Scoped, request: Request) -> KnowledgeAnswer:
    await permit(access, request)
    matches = await search_chunks(access, body.question)
    if matches:
        await audit(
            access,
            "knowledge.tested",
            "knowledge",
            UUID(matches[0]["source_id"]),
            request.state.request_id,
        )
    if not matches:
        return KnowledgeAnswer(
            answer="I couldn’t find that in the current knowledge base. Please add a source or offer human support.",
            source_ids=[],
            source_titles=[],
            grounded=False,
        )
    answer = "\n\n".join(item["excerpt"][:900] for item in matches)
    return KnowledgeAnswer(
        answer=answer,
        source_ids=[UUID(item["source_id"]) for item in matches],
        source_titles=[item["title"] for item in matches],
        grounded=True,
    )
