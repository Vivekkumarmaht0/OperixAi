from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, StringConstraints
from sqlalchemy import text

from app.core.errors import Problem, inaccessible
from app.db.session import Access
from app.modules.billing.quotas import active_agents
from app.modules.billing.service import latest, require_feature, workspace_lock
from app.modules.workspaces.routes import RetryKey, Scoped
from app.modules.workspaces.service import audit

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/agents")


class AgentCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class AgentState(BaseModel):
    active: bool


class Agent(AgentCreate, AgentState):
    id: UUID


async def may_manage(access: Access, request: Request) -> None:
    if access.role not in {"owner", "manager"}:
        raise Problem(403, "role_required", "Your role does not include agent management.")
    await require_feature(access, request.app.state.config, "agents")


async def check_capacity(access: Access, request: Request) -> None:
    sub = await latest(access, request.app.state.config.billing_mode)
    if not sub or await active_agents(access) >= sub["agent_limit"]:
        raise Problem(409, "agent_limit", "This workspace has reached its active agent limit.")


@router.get("", operation_id="listAgents")
async def list_agents(access: Scoped, request: Request) -> list[Agent]:
    await may_manage(access, request)
    rows = await access.session.execute(
        text("""
        SELECT id,name,active FROM operix.agents
        WHERE workspace_id=:workspace AND deleted_at IS NULL ORDER BY created_at,id
    """),
        {"workspace": access.workspace_id},
    )
    return [Agent.model_validate(row) for row in rows.mappings()]


async def find(access: Access, agent_id: UUID) -> Agent | None:
    result = await access.session.execute(
        text("""
        SELECT id,name,active FROM operix.agents WHERE workspace_id=:workspace AND id=:id AND deleted_at IS NULL
    """),
        {"workspace": access.workspace_id, "id": agent_id},
    )
    row = result.mappings().first()
    return Agent.model_validate(row) if row else None


@router.post("", status_code=201, operation_id="createAgent")
async def create_agent(body: AgentCreate, key: RetryKey, access: Scoped, request: Request) -> Agent:
    await workspace_lock(access)
    await may_manage(access, request)
    existing = await find(access, key)
    if existing:
        if existing.name != body.name:
            raise Problem(
                409, "idempotency_conflict", "This request key belongs to a different agent."
            )
        return existing
    deleted = await access.session.scalar(
        text("SELECT deleted_at FROM operix.agents WHERE workspace_id=:workspace AND id=:id"),
        {"workspace": access.workspace_id, "id": key},
    )
    if deleted is not None:
        raise Problem(409, "agent_deleted", "This request belongs to a deleted agent.")
    await check_capacity(access, request)
    await access.session.execute(
        text("""
        INSERT INTO operix.agents(workspace_id,id,name,active) VALUES (:workspace,:id,:name,true)
    """),
        {"workspace": access.workspace_id, "id": key, "name": body.name},
    )
    await audit(access, "agent.created", "agent", key, request.state.request_id)
    return Agent(id=key, name=body.name, active=True)


@router.patch("/{agent_id}", operation_id="setAgentState")
async def set_agent_state(
    agent_id: UUID, body: AgentState, access: Scoped, request: Request
) -> Agent:
    await workspace_lock(access)
    await may_manage(access, request)
    agent = await find(access, agent_id)
    if not agent:
        raise inaccessible()
    if agent.active == body.active:
        return agent
    if body.active:
        await check_capacity(access, request)
    await access.session.execute(
        text("""
        UPDATE operix.agents SET active=:active WHERE workspace_id=:workspace AND id=:id
    """),
        {"workspace": access.workspace_id, "id": agent.id, "active": body.active},
    )
    action = "agent.activated" if body.active else "agent.paused"
    await audit(access, action, "agent", agent.id, request.state.request_id)
    return Agent(id=agent.id, name=agent.name, active=body.active)


@router.delete("/{agent_id}", status_code=204, operation_id="deleteAgent")
async def delete_agent(agent_id: UUID, access: Scoped, request: Request) -> None:
    await workspace_lock(access)
    if access.role != "owner":
        raise Problem(403, "role_required", "Only the workspace owner can delete agents.")
    await may_manage(access, request)
    result = await access.session.execute(
        text("""
        UPDATE operix.agents SET active=false, deleted_at=now()
        WHERE workspace_id=:workspace AND id=:id AND deleted_at IS NULL
        RETURNING id
        """),
        {"workspace": access.workspace_id, "id": agent_id},
    )
    if result.scalar_one_or_none() is None:
        raise inaccessible()
    await audit(access, "agent.deleted", "agent", agent_id, request.state.request_id)
