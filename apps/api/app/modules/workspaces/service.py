import hashlib
import hmac
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import Problem, inaccessible
from app.db.session import Access
from .schemas import AuditEvent, Invite, InviteCode, Member, Workspace


async def list_workspaces(db: AsyncSession) -> list[Workspace]:
    rows = await db.execute(text("SELECT * FROM operix.my_workspaces()"))
    return [Workspace.model_validate(row) for row in rows.mappings()]


async def create(db: AsyncSession, name: str, key: UUID, request_id: UUID) -> Workspace:
    wid = await db.scalar(
        text("SELECT operix.create_workspace(:name,:key,:request)"),
        {"name": name, "key": key, "request": request_id},
    )
    row = (
        (await db.execute(text("SELECT * FROM operix.my_workspaces() WHERE id=:w"), {"w": wid}))
        .mappings()
        .first()
    )
    if row is None:
        raise inaccessible()
    return Workspace.model_validate(row)


async def profile(access: Access) -> Workspace:
    result = await access.session.execute(
        text(
            "SELECT id,name,slug,timezone,currency,CAST(:role AS text) AS role FROM operix.workspaces WHERE id=:w"
        ),
        {"w": access.workspace_id, "role": access.role},
    )
    return Workspace.model_validate(result.mappings().one())


async def audit(a: Access, action: str, kind: str, resource: UUID, request_id: UUID) -> None:
    await a.session.execute(
        text(
            "INSERT INTO operix.audit_logs(workspace_id,actor_id,action,resource_type,resource_id,request_id) "
            "VALUES(:w,:actor,:action,:kind,:resource,:request)"
        ),
        {
            "w": a.workspace_id,
            "actor": a.identity.id,
            "action": action,
            "kind": kind,
            "resource": resource,
            "request": request_id,
        },
    )


async def rename(a: Access, name: str, request_id: UUID) -> Workspace:
    changed = await a.session.scalar(
        text(
            "UPDATE operix.workspaces SET name=:name,updated_at=now() WHERE id=:w AND name<>:name RETURNING id"
        ),
        {"name": name, "w": a.workspace_id},
    )
    if changed:
        await audit(a, "workspace.renamed", "workspace", a.workspace_id, request_id)
    return await profile(a)


async def members(a: Access) -> list[Member]:
    rows = await a.session.execute(
        text(
            "SELECT user_id,role FROM operix.memberships WHERE workspace_id=:w AND status='active' ORDER BY created_at,user_id"
        ),
        {"w": a.workspace_id},
    )
    return [Member.model_validate(row) for row in rows.mappings()]


async def remove_member(a: Access, target: UUID, request_id: UUID) -> None:
    target_role = await a.session.scalar(
        text("SELECT role FROM operix.memberships WHERE workspace_id=:w AND user_id=:u"),
        {"w": a.workspace_id, "u": target},
    )
    if not target_role:
        raise inaccessible()
    if target_role == "owner":
        raise Problem(409, "owner_protected", "The founding owner must remain in the workspace.")
    changed = await a.session.scalar(
        text(
            "UPDATE operix.memberships SET status='removed',updated_at=clock_timestamp() WHERE workspace_id=:w AND user_id=:u "
            "AND status='active' RETURNING user_id"
        ),
        {"w": a.workspace_id, "u": target},
    )
    if changed:
        await audit(a, "member.removed", "membership", target, request_id)


async def invite(a: Access, body: Invite, key: UUID, request_id: UUID, secret: str) -> InviteCode:
    token = hmac.new(
        secret.encode(), f"{a.workspace_id}/{a.identity.id}/{key}".encode(), hashlib.sha256
    ).hexdigest()
    digest = hashlib.sha256(token.encode()).hexdigest()
    params = {
        "w": a.workspace_id,
        "actor": a.identity.id,
        "email": body.email.lower(),
        "role": body.role,
        "digest": digest,
    }
    created = await a.session.scalar(
        text(
            "INSERT INTO operix.invitations(workspace_id,email,role,token_hash,invited_by,expires_at) "
            "VALUES (:w,:email,:role,:digest,:actor,now()+interval '48 hours') "
            "ON CONFLICT (token_hash) DO NOTHING RETURNING id"
        ),
        params,
    )
    if created:
        await audit(a, "invitation.created", "invitation", created, request_id)
    row = (
        (
            await a.session.execute(
                text(
                    "SELECT email,role,expires_at FROM operix.invitations WHERE workspace_id=:w AND token_hash=:digest"
                ),
                params,
            )
        )
        .mappings()
        .one()
    )
    if row["email"] != params["email"] or row["role"] != body.role:
        raise Problem(
            409, "idempotency_conflict", "This request key was used with different details."
        )
    return InviteCode(code=f"{a.workspace_id}.{token}", expires_at=row["expires_at"])


async def redeem(db: AsyncSession, wid: UUID, token: str, request_id: UUID) -> None:
    digest = hashlib.sha256(token.encode()).hexdigest()
    if not await db.scalar(
        text("SELECT operix.accept_invite(:w,:digest,:request)"),
        {"w": wid, "digest": digest, "request": request_id},
    ):
        raise inaccessible()


async def history(a: Access) -> list[AuditEvent]:
    rows = await a.session.execute(
        text(
            "SELECT id,action,resource_type,resource_id,occurred_at FROM operix.audit_logs WHERE workspace_id=:w "
            "ORDER BY occurred_at DESC,id DESC LIMIT 50"
        ),
        {"w": a.workspace_id},
    )
    return [AuditEvent.model_validate(row) for row in rows.mappings()]
