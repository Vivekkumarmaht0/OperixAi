"""Owner-authored workflows with internal-only effects."""

import hashlib
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.core.errors import Problem, inaccessible
from app.db.session import Access
from app.modules.billing.service import require_feature, workspace_lock
from app.modules.workspaces.routes import RetryKey, Scoped
from app.modules.workspaces.service import audit

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/workflows")


class WorkflowInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    trigger_kind: Literal["manual", "inbox_created"]
    condition_contains: str = Field(default="", max_length=100)
    notification_text: str = Field(min_length=1, max_length=500)
    requires_approval: bool = False
    enabled: bool = False


class WorkflowUpdate(WorkflowInput):
    revision: int = Field(ge=1)


class Workflow(BaseModel):
    id: UUID
    name: str
    trigger_kind: str
    condition_contains: str
    notification_text: str
    requires_approval: bool
    enabled: bool
    revision: int
    created_at: datetime
    updated_at: datetime


class RunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sample_text: str = Field(default="", max_length=500)


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    approve: bool


class WorkflowRun(BaseModel):
    id: UUID
    workflow_id: UUID
    workflow_revision: int
    trigger_kind: str
    state: str
    attempts: int
    created_at: datetime
    finished_at: datetime | None


class WorkflowNotification(BaseModel):
    id: UUID
    run_id: UUID
    body: str
    created_at: datetime


async def permit(access: Access, request: Request) -> None:
    if access.role != "owner":
        raise Problem(403, "owner_required", "Only the workspace owner can manage workflows.")
    await require_feature(access, request.app.state.config, "dashboard")


async def get_workflow(access: Access, workflow_id: UUID) -> dict[str, Any]:
    row = (
        (
            await access.session.execute(
                text("SELECT * FROM operix.workflows WHERE workspace_id=:w AND id=:id"),
                {"w": access.workspace_id, "id": workflow_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise inaccessible()
    return dict(row)


@router.get("", operation_id="listWorkflows")
async def list_workflows(request: Request, access: Scoped) -> list[Workflow]:
    await permit(access, request)
    rows = await access.session.execute(
        text("""SELECT * FROM operix.workflows WHERE workspace_id=:w
                ORDER BY updated_at DESC,id DESC LIMIT 100"""),
        {"w": access.workspace_id},
    )
    return [Workflow.model_validate(row) for row in rows.mappings()]


@router.post("", status_code=201, operation_id="createWorkflow")
async def create_workflow(
    body: WorkflowInput, key: RetryKey, request: Request, access: Scoped
) -> Workflow:
    await permit(access, request)
    await workspace_lock(access)
    exists = await access.session.scalar(
        text("SELECT id FROM operix.workflows WHERE workspace_id=:w AND id=:id"),
        {"w": access.workspace_id, "id": key},
    )
    if not exists:
        total = await access.session.scalar(
            text("SELECT count(*) FROM operix.workflows WHERE workspace_id=:w"),
            {"w": access.workspace_id},
        )
        if total is not None and total >= 50:
            raise Problem(409, "workflow_limit", "This workspace already has 50 workflows.")
    values = body.model_dump()
    inserted = await access.session.scalar(
        text("""INSERT INTO operix.workflows
                (workspace_id,id,name,trigger_kind,condition_contains,notification_text,
                 requires_approval,enabled,created_by)
                VALUES (:w,:id,:name,:trigger_kind,:condition_contains,:notification_text,
                        :requires_approval,:enabled,:actor)
                ON CONFLICT (workspace_id,id) DO NOTHING RETURNING id"""),
        {"w": access.workspace_id, "id": key, "actor": access.identity.id, **values},
    )
    row = await get_workflow(access, key)
    if any(row[field] != value for field, value in values.items()):
        raise Problem(409, "idempotency_conflict", "This request key belongs to another workflow.")
    if inserted:
        await audit(access, "workflow.saved", "workflow", key, request.state.request_id)
    return Workflow.model_validate(row)


@router.patch("/{workflow_id}", operation_id="updateWorkflow")
async def update_workflow(
    workflow_id: UUID, body: WorkflowUpdate, request: Request, access: Scoped
) -> Workflow:
    await permit(access, request)
    values = body.model_dump()
    row = (
        (
            await access.session.execute(
                text("""UPDATE operix.workflows SET name=:name,trigger_kind=:trigger_kind,
                    condition_contains=:condition_contains,notification_text=:notification_text,
                    requires_approval=:requires_approval,enabled=:enabled,revision=revision+1,
                    updated_at=now()
                WHERE workspace_id=:w AND id=:id AND revision=:revision
                RETURNING *"""),
                {"w": access.workspace_id, "id": workflow_id, **values},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        await get_workflow(access, workflow_id)
        raise Problem(409, "revision_conflict", "This workflow changed. Reload before saving.")
    await audit(access, "workflow.saved", "workflow", workflow_id, request.state.request_id)
    return Workflow.model_validate(row)


async def execute(access: Access, workflow: dict[str, Any], key: UUID, message: str) -> WorkflowRun:
    digest = hashlib.sha256(f"{workflow['revision']}\0{message}".encode()).hexdigest()
    matched = not workflow["condition_contains"] or (
        workflow["condition_contains"].casefold() in message.casefold()
    )
    state = (
        "skipped"
        if not matched
        else ("pending_approval" if workflow["requires_approval"] else "completed")
    )
    row = (
        (
            await access.session.execute(
                text("""INSERT INTO operix.workflow_runs
                (workspace_id,workflow_id,workflow_revision,trigger_key,input_digest,
                 trigger_kind,state,notification_text,finished_at)
                VALUES (:w,:workflow,:revision,:key,:digest,:trigger,:state,:notification,
                        CASE WHEN :state='pending_approval' THEN NULL ELSE now() END)
                ON CONFLICT (workspace_id,workflow_id,trigger_key) DO NOTHING
                RETURNING *"""),
                {
                    "w": access.workspace_id,
                    "workflow": workflow["id"],
                    "revision": workflow["revision"],
                    "key": key,
                    "digest": digest,
                    "trigger": workflow["trigger_kind"],
                    "state": state,
                    "notification": workflow["notification_text"],
                },
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        row = (
            (
                await access.session.execute(
                    text("""SELECT * FROM operix.workflow_runs WHERE workspace_id=:w
                    AND workflow_id=:workflow AND trigger_key=:key"""),
                    {"w": access.workspace_id, "workflow": workflow["id"], "key": key},
                )
            )
            .mappings()
            .one()
        )
        if row["input_digest"] != digest:
            raise Problem(409, "idempotency_conflict", "This run key belongs to different input.")
    elif state == "completed":
        try:
            async with access.session.begin_nested():
                await access.session.execute(
                    text("""INSERT INTO operix.workflow_notifications(workspace_id,run_id,body)
                            VALUES (:w,:run,:body) ON CONFLICT (workspace_id,run_id) DO NOTHING"""),
                    {
                        "w": access.workspace_id,
                        "run": row["id"],
                        "body": workflow["notification_text"],
                    },
                )
        except SQLAlchemyError:
            row = (
                (
                    await access.session.execute(
                        text("""UPDATE operix.workflow_runs SET state='failed',finished_at=now()
                        WHERE workspace_id=:w AND id=:id RETURNING *"""),
                        {"w": access.workspace_id, "id": row["id"]},
                    )
                )
                .mappings()
                .one()
            )
    return WorkflowRun.model_validate(row)


@router.post("/{workflow_id}/run", status_code=201, operation_id="runWorkflow")
async def run_workflow(
    workflow_id: UUID, body: RunInput, key: RetryKey, request: Request, access: Scoped
) -> WorkflowRun:
    await permit(access, request)
    workflow = await get_workflow(access, workflow_id)
    if not workflow["enabled"] or workflow["trigger_kind"] != "manual":
        raise Problem(409, "workflow_unavailable", "Enable a manual workflow before running it.")
    run = await execute(access, workflow, key, body.sample_text)
    await audit(access, "workflow.run", "workflow", workflow_id, request.state.request_id)
    return run


async def fire_inbox(access: Access, thread_id: UUID, message: str) -> None:
    rows = await access.session.execute(
        text("""SELECT * FROM operix.workflows WHERE workspace_id=:w
                AND trigger_kind='inbox_created' AND enabled ORDER BY id LIMIT 50"""),
        {"w": access.workspace_id},
    )
    for workflow in rows.mappings():
        await execute(access, dict(workflow), thread_id, message)


@router.get("/runs", operation_id="listWorkflowRuns")
async def list_runs(request: Request, access: Scoped) -> list[WorkflowRun]:
    await permit(access, request)
    rows = await access.session.execute(
        text("""SELECT * FROM operix.workflow_runs WHERE workspace_id=:w
                ORDER BY created_at DESC,id DESC LIMIT 100"""),
        {"w": access.workspace_id},
    )
    return [WorkflowRun.model_validate(row) for row in rows.mappings()]


@router.get("/notifications", operation_id="listWorkflowNotifications")
async def list_notifications(request: Request, access: Scoped) -> list[WorkflowNotification]:
    await permit(access, request)
    rows = await access.session.execute(
        text("""SELECT * FROM operix.workflow_notifications WHERE workspace_id=:w
                ORDER BY created_at DESC,id DESC LIMIT 100"""),
        {"w": access.workspace_id},
    )
    return [WorkflowNotification.model_validate(row) for row in rows.mappings()]


@router.post("/runs/{run_id}/decision", operation_id="decideWorkflowRun")
async def decide_run(run_id: UUID, body: Decision, request: Request, access: Scoped) -> WorkflowRun:
    await permit(access, request)
    row = (
        (
            await access.session.execute(
                text(
                    """SELECT * FROM operix.workflow_runs WHERE workspace_id=:w AND id=:id FOR UPDATE"""
                ),
                {"w": access.workspace_id, "id": run_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise inaccessible()
    if row["state"] != "pending_approval":
        raise Problem(409, "decision_unavailable", "This run no longer needs approval.")
    state = "completed" if body.approve else "rejected"
    updated = (
        (
            await access.session.execute(
                text("""UPDATE operix.workflow_runs SET state=:state,finished_at=now(),decided_by=:actor
                WHERE workspace_id=:w AND id=:id RETURNING *"""),
                {
                    "w": access.workspace_id,
                    "id": run_id,
                    "state": state,
                    "actor": access.identity.id,
                },
            )
        )
        .mappings()
        .one()
    )
    if body.approve:
        await access.session.execute(
            text("""INSERT INTO operix.workflow_notifications(workspace_id,run_id,body)
                    VALUES (:w,:run,:body) ON CONFLICT (workspace_id,run_id) DO NOTHING"""),
            {"w": access.workspace_id, "run": run_id, "body": row["notification_text"]},
        )
    await audit(
        access, "workflow.decided", "workflow", row["workflow_id"], request.state.request_id
    )
    return WorkflowRun.model_validate(updated)


@router.post("/runs/{run_id}/retry", operation_id="retryWorkflowRun")
async def retry_run(run_id: UUID, request: Request, access: Scoped) -> WorkflowRun:
    await permit(access, request)
    row = (
        (
            await access.session.execute(
                text(
                    """SELECT * FROM operix.workflow_runs WHERE workspace_id=:w AND id=:id FOR UPDATE"""
                ),
                {"w": access.workspace_id, "id": run_id},
            )
        )
        .mappings()
        .first()
    )
    if row is None:
        raise inaccessible()
    if row["state"] != "failed" or row["attempts"] >= 5:
        raise Problem(409, "retry_unavailable", "This run cannot be retried.")
    await access.session.execute(
        text("""INSERT INTO operix.workflow_notifications(workspace_id,run_id,body)
                VALUES (:w,:run,:body) ON CONFLICT (workspace_id,run_id) DO NOTHING"""),
        {"w": access.workspace_id, "run": run_id, "body": row["notification_text"]},
    )
    updated = (
        (
            await access.session.execute(
                text("""UPDATE operix.workflow_runs SET state='completed',attempts=attempts+1,
                finished_at=now() WHERE workspace_id=:w AND id=:id RETURNING *"""),
                {"w": access.workspace_id, "id": run_id},
            )
        )
        .mappings()
        .one()
    )
    await audit(
        access, "workflow.retried", "workflow", row["workflow_id"], request.state.request_id
    )
    return WorkflowRun.model_validate(updated)
