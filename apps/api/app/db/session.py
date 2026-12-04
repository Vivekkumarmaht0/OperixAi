from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.errors import Problem, inaccessible
from app.core.identity import Identity


@dataclass(frozen=True)
class Access:
    session: AsyncSession
    identity: Identity
    role: str
    workspace_id: UUID


@asynccontextmanager
async def transaction(
    factory: async_sessionmaker[AsyncSession], actor: Identity
) -> AsyncIterator[AsyncSession]:
    async with factory.begin() as db:
        await db.execute(
            text("SELECT set_config('app.actor_id',:id,true),set_config('app.email',:email,true)"),
            {"id": str(actor.id), "email": actor.email},
        )
        await db.execute(
            text("INSERT INTO operix.users(id,email) VALUES (:id,:email) ON CONFLICT DO NOTHING"),
            {"id": actor.id, "email": actor.email},
        )
        status = await db.scalar(
            text("SELECT status FROM operix.users WHERE id=:id"), {"id": actor.id}
        )
        if status != "active":
            raise Problem(403, "inactive_account", "The account is unavailable.")
        yield db


async def authorize(db: AsyncSession, actor: Identity, wid: UUID, owner: bool = False) -> Access:
    role = await db.scalar(text("SELECT operix.lock_role(:w)"), {"w": wid})
    if not role:
        raise inaccessible()
    if owner and role != "owner":
        raise Problem(403, "owner_required", "Workspace owner access is required.")
    await db.execute(text("SELECT set_config('app.workspace_id',:w,true)"), {"w": str(wid)})
    return Access(db, actor, str(role), wid)
