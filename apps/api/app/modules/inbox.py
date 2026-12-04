from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.core.errors import Problem, inaccessible
from app.db.session import Access
from app.modules.billing.service import require_feature
from app.modules.workflows import fire_inbox
from app.modules.workspaces.routes import Scoped

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/inbox")
Channel = Literal["website", "whatsapp", "instagram", "messenger", "email"]
Mode = Literal["human", "ai"]


class ThreadInput(BaseModel):
    channel: Channel = "website"
    customer_name: str = Field(min_length=1, max_length=120)
    customer_contact: str = Field(default="", max_length=255)
    subject: str = Field(default="", max_length=200)
    message: str = Field(min_length=1, max_length=10000)


class ThreadUpdate(BaseModel):
    mode: Mode | None = None
    status: Literal["open", "closed"] | None = None
    assignee_id: UUID | None = None


class MessageInput(BaseModel):
    kind: Literal["human", "note"]
    body: str = Field(min_length=1, max_length=10000)


class InboxThread(BaseModel):
    id: UUID
    channel: Channel
    customer_name: str
    customer_contact: str
    subject: str
    mode: Mode
    status: str
    assignee_id: UUID | None
    updated_at: datetime


class InboxMessage(BaseModel):
    id: UUID
    kind: str
    body: str
    created_at: datetime


async def permitted(access: Access, request: Request) -> None:
    await require_feature(access, request.app.state.config, "dashboard")
    if access.role not in {"owner", "manager", "support"}:
        raise Problem(403, "role_required", "Inbox access requires a support role.")


@router.get("", operation_id="listInboxThreads")
async def list_threads(request: Request, access: Scoped) -> list[InboxThread]:
    await permitted(access, request)
    rows = await access.session.execute(
        text("""SELECT id,channel,customer_name,customer_contact,subject,mode,status,
                    assignee_id,updated_at FROM operix.inbox_threads
                WHERE workspace_id=:w AND (:all_threads OR assignee_id=:actor)
                ORDER BY updated_at DESC,id DESC LIMIT 100"""),
        {
            "w": access.workspace_id,
            "all_threads": access.role in {"owner", "manager"},
            "actor": access.identity.id,
        },
    )
    return [InboxThread.model_validate(row) for row in rows.mappings()]


@router.post("", status_code=201, operation_id="createInboxThread")
async def create_thread(body: ThreadInput, request: Request, access: Scoped) -> InboxThread:
    await permitted(access, request)
    if access.role not in {"owner", "manager"}:
        raise Problem(403, "role_required", "Only an owner or manager can add conversations.")
    if body.channel != "website":
        raise Problem(
            409, "channel_unavailable", "Connect this channel before receiving conversations."
        )
    row = (
        (
            await access.session.execute(
                text("""INSERT INTO operix.inbox_threads(workspace_id,channel,customer_name,customer_contact,subject)
                VALUES (:w,:channel,:name,:contact,:subject)
                RETURNING id,channel,customer_name,customer_contact,subject,mode,status,assignee_id,updated_at"""),
                {
                    "w": access.workspace_id,
                    "channel": body.channel,
                    "name": body.customer_name,
                    "contact": body.customer_contact,
                    "subject": body.subject,
                },
            )
        )
        .mappings()
        .one()
    )
    await access.session.execute(
        text("""INSERT INTO operix.inbox_messages(workspace_id,thread_id,kind,body)
                VALUES (:w,:thread,'customer',:body)"""),
        {"w": access.workspace_id, "thread": row["id"], "body": body.message},
    )
    await fire_inbox(access, row["id"], body.message)
    return InboxThread.model_validate(row)


async def thread(access: Access, thread_id: UUID) -> None:
    found = await access.session.scalar(
        text("""SELECT id FROM operix.inbox_threads WHERE workspace_id=:w AND id=:id
                AND (:all_threads OR assignee_id=:actor)"""),
        {
            "w": access.workspace_id,
            "id": thread_id,
            "all_threads": access.role in {"owner", "manager"},
            "actor": access.identity.id,
        },
    )
    if not found:
        raise inaccessible()


@router.get("/{thread_id}/messages", operation_id="listInboxMessages")
async def list_messages(thread_id: UUID, request: Request, access: Scoped) -> list[InboxMessage]:
    await permitted(access, request)
    await thread(access, thread_id)
    rows = await access.session.execute(
        text("""SELECT id,kind,body,created_at FROM operix.inbox_messages
                WHERE workspace_id=:w AND thread_id=:id ORDER BY created_at,id LIMIT 200"""),
        {"w": access.workspace_id, "id": thread_id},
    )
    return [InboxMessage.model_validate(row) for row in rows.mappings()]


@router.post("/{thread_id}/messages", status_code=201, operation_id="addInboxMessage")
async def add_message(
    thread_id: UUID, body: MessageInput, request: Request, access: Scoped
) -> InboxMessage:
    await permitted(access, request)
    await thread(access, thread_id)
    row = (
        (
            await access.session.execute(
                text("""INSERT INTO operix.inbox_messages(workspace_id,thread_id,kind,body,actor_id)
                VALUES (:w,:id,:kind,:body,:actor) RETURNING id,kind,body,created_at"""),
                {
                    "w": access.workspace_id,
                    "id": thread_id,
                    "kind": body.kind,
                    "body": body.body,
                    "actor": access.identity.id,
                },
            )
        )
        .mappings()
        .one()
    )
    await access.session.execute(
        text("UPDATE operix.inbox_threads SET updated_at=now() WHERE workspace_id=:w AND id=:id"),
        {"w": access.workspace_id, "id": thread_id},
    )
    return InboxMessage.model_validate(row)


@router.patch("/{thread_id}", operation_id="updateInboxThread")
async def update_thread(
    thread_id: UUID, body: ThreadUpdate, request: Request, access: Scoped
) -> InboxThread:
    await permitted(access, request)
    await thread(access, thread_id)
    if "assignee_id" in body.model_fields_set and access.role == "support":
        raise Problem(403, "role_required", "Only an owner or manager can assign conversations.")
    if body.assignee_id:
        assigned = await access.session.scalar(
            text("""SELECT user_id FROM operix.memberships WHERE workspace_id=:w
                    AND user_id=:user AND status='active'"""),
            {"w": access.workspace_id, "user": body.assignee_id},
        )
        if not assigned:
            raise Problem(422, "assignee_invalid", "Choose an active team member.")
    assignee_present = "assignee_id" in body.model_fields_set
    row = (
        (
            await access.session.execute(
                text("""UPDATE operix.inbox_threads SET mode=COALESCE(:mode,mode),
                    status=COALESCE(:status,status),
                    assignee_id=CASE WHEN :assignee_present THEN :assignee ELSE assignee_id END,
                    updated_at=now()
                WHERE workspace_id=:w AND id=:id
                RETURNING id,channel,customer_name,customer_contact,subject,mode,status,assignee_id,updated_at"""),
                {
                    "w": access.workspace_id,
                    "id": thread_id,
                    "mode": body.mode,
                    "status": body.status,
                    "assignee": body.assignee_id,
                    "assignee_present": assignee_present,
                },
            )
        )
        .mappings()
        .one()
    )
    return InboxThread.model_validate(row)
