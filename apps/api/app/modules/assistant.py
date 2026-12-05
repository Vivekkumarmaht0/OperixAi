import json
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import text

from app.core.errors import Problem, inaccessible
from app.db.session import Access, authorize, transaction
from app.modules import agents, assistant_provider as provider
from app.modules.billing import quotas
from app.modules.billing.service import require_feature, workspace_lock
from app.modules.workspaces.routes import Actor, RetryKey, Scoped

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/assistant")


class Prompt(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Conversation(BaseModel):
    id: UUID
    title: str
    created_at: datetime


class ConversationTitle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class Turn(BaseModel):
    id: UUID
    prompt: str
    answer: str | None
    state: Literal["pending", "completed", "failed"]
    proposal: provider.Proposal | None
    action_completed: bool
    created_at: datetime


def scope(access: Access) -> dict[str, UUID]:
    return {"workspace": access.workspace_id, "owner": access.identity.id}


async def permit(access: Access, request: Request) -> None:
    if access.role != "owner":
        raise Problem(403, "owner_required", "AI Workspace is available to the workspace owner.")
    await require_feature(access, request.app.state.config, "dashboard")


async def find_turn(access: Access, conversation: UUID, turn: UUID) -> dict[str, Any] | None:
    row = (
        (
            await access.session.execute(
                text("""
        SELECT * FROM operix.assistant_turns
        WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation AND id=:turn
    """),
                {**scope(access), "conversation": conversation, "turn": turn},
            )
        )
        .mappings()
        .first()
    )
    return dict(row) if row else None


@router.get("/conversations", operation_id="listAssistantConversations")
async def conversations(access: Scoped, request: Request) -> list[Conversation]:
    await permit(access, request)
    rows = await access.session.execute(
        text("""
        SELECT id,title,created_at FROM operix.assistant_conversations
        WHERE workspace_id=:workspace AND owner_id=:owner AND deleted_at IS NULL
        ORDER BY created_at DESC,id DESC LIMIT 50
    """),
        scope(access),
    )
    return [Conversation.model_validate(row) for row in rows.mappings()]


@router.get("/conversations/{conversation_id}", operation_id="getAssistantConversation")
async def history(conversation_id: UUID, access: Scoped, request: Request) -> list[Turn]:
    await permit(access, request)
    exists = await access.session.scalar(
        text("""
        SELECT id FROM operix.assistant_conversations
        WHERE workspace_id=:workspace AND owner_id=:owner AND id=:conversation
            AND deleted_at IS NULL
    """),
        {**scope(access), "conversation": conversation_id},
    )
    if not exists:
        raise inaccessible()
    rows = await access.session.execute(
        text("""
        SELECT * FROM operix.assistant_turns
        WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation
        ORDER BY created_at,id LIMIT 100
    """),
        {**scope(access), "conversation": conversation_id},
    )
    return [Turn.model_validate(row) for row in rows.mappings()]


@router.patch("/conversations/{conversation_id}", operation_id="renameAssistantConversation")
async def rename_conversation(
    conversation_id: UUID, body: ConversationTitle, access: Scoped, request: Request
) -> Conversation:
    await permit(access, request)
    updated = await access.session.execute(
        text("""
            UPDATE operix.assistant_conversations SET title=:title
            WHERE workspace_id=:workspace AND owner_id=:owner AND id=:conversation
                AND deleted_at IS NULL
            RETURNING id,title,created_at
        """),
        {**scope(access), "conversation": conversation_id, "title": body.title},
    )
    row = updated.mappings().one_or_none()
    if row is None:
        raise inaccessible()
    return Conversation.model_validate(row)


@router.delete(
    "/conversations/{conversation_id}", status_code=204, operation_id="deleteAssistantConversation"
)
async def delete_conversation(conversation_id: UUID, access: Scoped, request: Request) -> Response:
    await workspace_lock(access)
    await permit(access, request)
    params = {**scope(access), "conversation": conversation_id}
    pending = await access.session.scalar(
        text("""
            SELECT EXISTS (
                SELECT FROM operix.assistant_turns
                WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation
                    AND state='pending' AND expires_at>now()
            )
        """),
        params,
    )
    if pending:
        raise Problem(409, "reply_pending", "Wait for the reply before deleting this conversation.")
    found = await access.session.scalar(
        text("""
            UPDATE operix.assistant_conversations
            SET title='Deleted conversation',deleted_at=COALESCE(deleted_at,now())
            WHERE workspace_id=:workspace AND owner_id=:owner AND id=:conversation
            RETURNING id
        """),
        params,
    )
    if found is None:
        raise inaccessible()
    await access.session.execute(
        text("""
            DELETE FROM operix.assistant_turns
            WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation
        """),
        params,
    )
    return Response(status_code=204)


async def snapshot(access: Access, request: Request) -> dict[str, Any]:
    usage = await quotas.usage(access, request.app.state.config)
    profile = (
        await access.session.execute(
            text("""
        SELECT name FROM operix.workspaces WHERE id=:workspace
    """),
            {"workspace": access.workspace_id},
        )
    ).scalar_one()
    rows = await access.session.execute(
        text("""
        SELECT id,name,active,published_version IS NOT NULL AS published
        FROM operix.agents WHERE workspace_id=:workspace AND deleted_at IS NULL
        ORDER BY created_at,id LIMIT 100
    """),
        {"workspace": access.workspace_id},
    )
    setup = (
        (
            await access.session.execute(
                text("""
                SELECT
                    EXISTS (
                        SELECT FROM operix.business_profiles
                        WHERE workspace_id=:workspace AND completed_at IS NOT NULL
                    ) AS profile_complete,
                    EXISTS (
                        SELECT FROM operix.business_profiles
                        WHERE workspace_id=:workspace AND data->>'website_url' <> ''
                    ) AS website_configured,
                    count(*) FILTER (WHERE state='ready') AS indexed_sources,
                    count(*) FILTER (WHERE state='ready' AND agent_visible) AS approved_sources
                FROM operix.knowledge_sources
                WHERE workspace_id=:workspace
            """),
                {"workspace": access.workspace_id},
            )
        )
        .mappings()
        .one()
    )
    return {
        "business": profile,
        "as_of": datetime.now(UTC).date().isoformat(),
        "source": "Operix workspace, agent registry and current allowance ledger",
        "usage": {
            **usage.model_dump(mode="json", exclude={"window_start", "window_end"}),
            "window_start": usage.window_start.date().isoformat(),
            "window_end": usage.window_end.date().isoformat(),
        },
        "setup": dict(setup),
        "agents": [
            {"id": str(row.id), "name": row.name, "active": row.active, "published": row.published}
            for row in rows
        ],
        "unavailable": ["sales", "profit", "orders", "customer behaviour", "marketing performance"],
    }


async def prepare(
    access: Access, request: Request, conversation: UUID, key: UUID, prompt: str
) -> tuple[UUID, dict[str, Any], list[dict[str, str]]] | Turn:
    await workspace_lock(access)
    await permit(access, request)
    deleted = await access.session.scalar(
        text("""
            SELECT deleted_at FROM operix.assistant_conversations
            WHERE workspace_id=:workspace AND owner_id=:owner AND id=:conversation
        """),
        {**scope(access), "conversation": conversation},
    )
    if deleted is not None:
        raise inaccessible()
    existing = await find_turn(access, conversation, key)
    now = datetime.now(UTC)
    if existing:
        if existing["prompt"] != prompt:
            raise Problem(
                409, "request_conflict", "This request key belongs to a different message."
            )
        if existing["state"] == "completed":
            return Turn.model_validate(existing)
        if existing["state"] == "pending" and existing["expires_at"] > now:
            raise Problem(
                409,
                "reply_pending",
                "A reply is already being prepared. Reload the conversation shortly.",
            )
    params = {**scope(access), "conversation": conversation, "turn": key}
    previous_conversation = await access.session.scalar(
        text("""
        SELECT conversation_id FROM operix.assistant_turns
        WHERE workspace_id=:workspace AND owner_id=:owner AND id=:turn
    """),
        params,
    )
    if previous_conversation and previous_conversation != conversation:
        raise Problem(409, "request_conflict", "This request key belongs to another conversation.")
    await access.session.execute(
        text("""
        UPDATE operix.assistant_turns SET state='failed'
        WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation
            AND state='pending' AND expires_at<=now()
    """),
        params,
    )
    pending = await access.session.scalar(
        text("""
        SELECT id FROM operix.assistant_turns
        WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation AND state='pending'
    """),
        params,
    )
    if pending:
        raise Problem(
            409, "reply_pending", "Wait for the current reply before sending another message."
        )
    count = await access.session.scalar(
        text("""
        SELECT count(*) FROM operix.assistant_turns
        WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation
    """),
        params,
    )
    if int(count or 0) >= 50 and not existing:
        raise Problem(409, "conversation_full", "Start a new conversation to continue.")
    lease = await quotas.reserve_reply(access, request.app.state.config, key)
    if not lease:
        raise Problem(409, "reply_pending", "This message is already being processed.")
    await access.session.execute(
        text("""
        INSERT INTO operix.assistant_conversations(workspace_id,owner_id,id,title)
        VALUES (:workspace,:owner,:conversation,:title) ON CONFLICT DO NOTHING
    """),
        {**params, "title": prompt[:80]},
    )
    await access.session.execute(
        text("""
        INSERT INTO operix.assistant_turns(workspace_id,owner_id,conversation_id,id,prompt,state,lease_id,expires_at)
        VALUES (:workspace,:owner,:conversation,:turn,:prompt,'pending',:lease,:expires)
        ON CONFLICT (workspace_id,owner_id,id) DO UPDATE
            SET state='pending',lease_id=:lease,expires_at=:expires
    """),
        {**params, "prompt": prompt, "lease": lease, "expires": now + quotas.LEASE},
    )
    rows = await access.session.execute(
        text("""
        SELECT prompt,answer FROM (
            SELECT prompt,answer,created_at,id FROM operix.assistant_turns
            WHERE workspace_id=:workspace AND owner_id=:owner AND conversation_id=:conversation
                AND state='completed' ORDER BY created_at DESC,id DESC LIMIT 8
        ) recent ORDER BY created_at,id
    """),
        params,
    )
    messages = []
    for row in rows:
        messages.extend(
            [{"role": "user", "text": row.prompt}, {"role": "model", "text": row.answer}]
        )
    messages.append({"role": "user", "text": prompt})
    return lease, await snapshot(access, request), messages


async def save_result(
    access: Access,
    request: Request,
    conversation: UUID,
    key: UUID,
    lease: UUID,
    generated: provider.GeneratedAnswer | None,
) -> Turn:
    await workspace_lock(access)
    row = await find_turn(access, conversation, key)
    if not row or row["lease_id"] != lease or row["state"] != "pending":
        raise Problem(
            409, "reply_conflict", "This reply is no longer current. Reload the conversation."
        )
    action = generated.action if generated and generated.action.kind != "none" else None
    if action and action.kind != "create_agent":
        try:
            agent_id = UUID(action.agent_id)
        except ValueError:
            action = None
        else:
            agent = await agents.find(access, agent_id)
            if not agent:
                action = None
            else:
                action.name = agent.name
    if action and action.kind == "create_agent" and not action.name.strip():
        action = None
    if generated:
        if not await quotas.settle_reply(access, request.app.state.config, key, lease):
            raise Problem(409, "reply_expired", "The reply timed out. Retry your message.")
    else:
        await quotas.release_reply(access, key, lease)
    result = await access.session.execute(
        text("""
        UPDATE operix.assistant_turns SET state=:state,answer=:answer,proposal=CAST(:proposal AS jsonb)
        WHERE workspace_id=:workspace AND owner_id=:owner AND id=:turn
        RETURNING *
    """),
        {
            **scope(access),
            "turn": key,
            "state": "completed" if generated else "failed",
            "answer": generated.answer if generated else None,
            "proposal": json.dumps(action.model_dump()) if action else None,
        },
    )
    return Turn.model_validate(result.mappings().one())


@router.post("/conversations/{conversation_id}/turns", operation_id="sendAssistantMessage")
async def send(
    workspace_id: UUID,
    conversation_id: UUID,
    body: Prompt,
    key: RetryKey,
    actor: Actor,
    request: Request,
) -> Turn:
    factory = request.app.state.sessions
    async with transaction(factory, actor) as db:
        access = await authorize(db, actor, workspace_id)
        prepared = await prepare(access, request, conversation_id, key, body.message)
    if isinstance(prepared, Turn):
        return prepared
    lease, context, messages = prepared
    try:
        generated = await provider.generate(request.app.state.config, context, messages)
    except Problem:
        async with transaction(factory, actor) as db:
            access = await authorize(db, actor, workspace_id, owner=True)
            await save_result(access, request, conversation_id, key, lease, None)
        raise
    async with transaction(factory, actor) as db:
        access = await authorize(db, actor, workspace_id, owner=True)
        await permit(access, request)
        return await save_result(access, request, conversation_id, key, lease, generated)


@router.post(
    "/conversations/{conversation_id}/turns/{turn_id}/confirm",
    operation_id="confirmAssistantAction",
)
async def confirm(conversation_id: UUID, turn_id: UUID, access: Scoped, request: Request) -> Turn:
    await workspace_lock(access)
    await permit(access, request)
    row = await find_turn(access, conversation_id, turn_id)
    if not row:
        raise inaccessible()
    if row["action_completed"]:
        return Turn.model_validate(row)
    if row["state"] != "completed" or not row["proposal"]:
        raise Problem(409, "action_missing", "This message has no action to confirm.")
    if datetime.now(UTC) > row["created_at"] + timedelta(minutes=15):
        raise Problem(409, "action_expired", "Ask the assistant to prepare a fresh action.")
    action = provider.Proposal.model_validate(row["proposal"])
    if action.kind == "create_agent":
        await agents.create_agent(agents.AgentCreate(name=action.name), turn_id, access, request)
    elif action.kind in {"pause_agent", "activate_agent"}:
        await agents.set_agent_state(
            UUID(action.agent_id),
            agents.AgentState(active=action.kind == "activate_agent"),
            access,
            request,
        )
    else:
        raise Problem(409, "action_missing", "This message has no action to confirm.")
    await access.session.execute(
        text("""
        UPDATE operix.assistant_turns SET action_completed=true
        WHERE workspace_id=:workspace AND owner_id=:owner AND id=:turn
    """),
        {**scope(access), "turn": turn_id},
    )
    updated = await find_turn(access, conversation_id, turn_id)
    return Turn.model_validate(updated)
