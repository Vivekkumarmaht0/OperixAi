from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import unauthenticated
from app.core.identity import Identity, Verifier
from app.db.session import Access, authorize, transaction
from . import service
from .schemas import AuditEvent, Invite, InviteCode, Member, Profile, Redeem, Workspace

router = APIRouter(prefix="/api/v1/workspaces")
bearer = HTTPBearer(auto_error=False)


async def authenticated(
    request: Request, credential: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> Identity:
    if credential is None:
        raise unauthenticated()
    verifier: Verifier = request.app.state.verifier
    return await verifier.verify(credential.credentials)


Actor = Annotated[Identity, Depends(authenticated)]


async def session(request: Request, actor: Actor) -> AsyncIterator[AsyncSession]:
    async with transaction(request.app.state.sessions, actor) as db:
        yield db


Database = Annotated[AsyncSession, Depends(session, scope="function")]
RetryKey = Annotated[UUID, Header(alias="Idempotency-Key")]


async def member_access(workspace_id: UUID, db: Database, actor: Actor) -> Access:
    return await authorize(db, actor, workspace_id)


async def owner_access(workspace_id: UUID, db: Database, actor: Actor) -> Access:
    return await authorize(db, actor, workspace_id, owner=True)


Owner = Annotated[Access, Depends(owner_access)]
Scoped = Annotated[Access, Depends(member_access)]


@router.get("", operation_id="listWorkspaces")
async def list_workspaces(db: Database) -> list[Workspace]:
    return await service.list_workspaces(db)


@router.post("", status_code=201, operation_id="createWorkspace")
async def create_workspace(
    body: Profile, key: RetryKey, request: Request, db: Database
) -> Workspace:
    return await service.create(db, body.name, key, request.state.request_id)


@router.post("/personal", operation_id="ensureAccount")
async def ensure_account(request: Request, db: Database, actor: Actor) -> Workspace:
    memberships = await service.list_workspaces(db)
    if memberships:
        return next((item for item in memberships if item.role == "owner"), memberships[0])
    # create_workspace scopes its retry key to the authenticated subject.
    return await service.create(db, "My business", actor.id, request.state.request_id)


@router.get("/{workspace_id}", operation_id="getWorkspace")
async def get_workspace(access: Scoped) -> Workspace:
    return await service.profile(access)


@router.patch("/{workspace_id}", operation_id="renameWorkspace")
async def rename_workspace(body: Profile, access: Owner, request: Request) -> Workspace:
    return await service.rename(access, body.name, request.state.request_id)


@router.get("/{workspace_id}/members", operation_id="listMembers")
async def list_members(access: Owner) -> list[Member]:
    return await service.members(access)


@router.delete("/{workspace_id}/members/{user_id}", status_code=204, operation_id="removeMember")
async def remove_member(user_id: UUID, access: Owner, request: Request) -> Response:
    await service.remove_member(access, user_id, request.state.request_id)
    return Response(status_code=204)


@router.post("/{workspace_id}/members/invitations", status_code=201, operation_id="inviteMember")
async def invite_member(body: Invite, key: RetryKey, access: Owner, request: Request) -> InviteCode:
    return await service.invite(
        access,
        body,
        key,
        request.state.request_id,
        request.app.state.config.invitation_secret.get_secret_value(),
    )


@router.post(
    "/{workspace_id}/members/invitations/accept", status_code=204, operation_id="acceptInvite"
)
async def accept_invite(
    workspace_id: UUID, body: Redeem, db: Database, request: Request
) -> Response:
    await service.redeem(db, workspace_id, body.token, request.state.request_id)
    return Response(status_code=204)


@router.get("/{workspace_id}/audit", operation_id="recentAudit")
async def recent_audit(access: Owner) -> list[AuditEvent]:
    return await service.history(access)
