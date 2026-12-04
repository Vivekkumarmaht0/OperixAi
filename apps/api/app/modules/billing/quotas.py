from calendar import monthrange
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import Settings
from app.core.errors import Problem
from app.db.session import Access

from .service import eligible, latest, workspace_lock

LEASE = timedelta(minutes=5)
WEEK = timedelta(days=7)


class QuotaUsage(BaseModel):
    agent_limit: int
    active_agents: int
    reply_limit: int
    replies_used: int
    replies_reserved: int
    window_start: datetime
    window_end: datetime


@dataclass(frozen=True)
class Window:
    start: datetime
    end: datetime


def add_months(anchor: datetime, count: int) -> datetime:
    year_offset, month_index = divmod(anchor.month - 1 + count, 12)
    year, month = anchor.year + year_offset, month_index + 1
    return anchor.replace(year=year, month=month, day=min(anchor.day, monthrange(year, month)[1]))


def anchored_window(anchor: datetime, at: datetime, interval: str) -> Window:
    anchor, at = anchor.astimezone(UTC), at.astimezone(UTC)
    if interval == "week":
        start = anchor + ((at - anchor) // WEEK) * WEEK
        return Window(start, start + WEEK)
    months = (at.year - anchor.year) * 12 + at.month - anchor.month
    if add_months(anchor, months) > at:
        months -= 1
    return Window(add_months(anchor, months), add_months(anchor, months + 1))


async def entitled(access: Access, cfg: Settings, now: datetime) -> dict[str, Any]:
    subscription = await latest(access, cfg.billing_mode)
    if not subscription or not eligible(subscription, now):
        raise Problem(402, "subscription_required", "A verified subscription is required.")
    return subscription


async def active_agents(access: Access) -> int:
    return int(
        await access.session.scalar(
            text("SELECT count(*) FROM operix.agents WHERE workspace_id=:workspace AND active"),
            {"workspace": access.workspace_id},
        )
        or 0
    )


async def quota_window(access: Access, sub: dict[str, Any], now: datetime) -> Window:
    paid_through = sub["paid_through"]
    interval = sub["quota_reset_interval"]
    # During renewal grace keep the last paid allowance instead of opening a new one.
    at = min(now, paid_through - timedelta(microseconds=1))
    if sub["interval"] == interval:
        cycle = (
            await access.session.execute(
                text("""
            SELECT cycle_start,cycle_end FROM operix.billing_events
            WHERE workspace_id=:workspace AND subscription_id=:subscription
                AND cycle_start<=:at AND cycle_end>:at
            ORDER BY cycle_start DESC, cycle_end DESC LIMIT 1
        """),
                {"workspace": access.workspace_id, "subscription": sub["id"], "at": at},
            )
        ).first()
        if cycle:
            return Window(cycle.cycle_start, min(cycle.cycle_end, paid_through))
    window = anchored_window(sub["quota_anchor"] or sub["period_start"], at, interval)
    return Window(window.start, min(window.end, paid_through))


async def reply_counts(
    access: Access, subscription: UUID, window: Window, now: datetime
) -> tuple[int, int]:
    row = (
        await access.session.execute(
            text("""
        SELECT count(*) FILTER (WHERE settled) AS used,
            count(*) FILTER (WHERE NOT settled AND expires_at>:now) AS reserved
        FROM operix.reply_usage
        WHERE workspace_id=:workspace AND subscription_id=:subscription AND window_start=:start
    """),
            {
                "workspace": access.workspace_id,
                "subscription": subscription,
                "start": window.start,
                "now": now,
            },
        )
    ).one()
    return int(row.used), int(row.reserved)


async def usage(access: Access, cfg: Settings) -> QuotaUsage:
    await workspace_lock(access)
    now = datetime.now(UTC)
    sub = await entitled(access, cfg, now)
    window = await quota_window(access, sub, now)
    used, reserved = await reply_counts(access, sub["id"], window, now)
    return QuotaUsage(
        agent_limit=sub["agent_limit"],
        active_agents=await active_agents(access),
        reply_limit=sub["reply_limit"],
        replies_used=used,
        replies_reserved=reserved,
        window_start=window.start,
        window_end=window.end,
    )


async def reserve_reply(
    access: Access, cfg: Settings, generation: UUID, *, now: datetime | None = None
) -> UUID | None:
    """Commit before generation. None means this generation already has a lease or reply."""
    await workspace_lock(access)
    now = now or datetime.now(UTC)
    sub = await entitled(access, cfg, now)
    keys = {"workspace": access.workspace_id, "generation": generation}
    existing = (
        await access.session.execute(
            text("""
        SELECT settled, expires_at FROM operix.reply_usage
        WHERE workspace_id=:workspace AND generation_id=:generation
    """),
            keys,
        )
    ).first()
    if existing and (existing.settled or existing.expires_at > now):
        return None
    window = await quota_window(access, sub, now)
    used, reserved = await reply_counts(access, sub["id"], window, now)
    if used + reserved >= sub["reply_limit"]:
        raise Problem(429, "reply_limit", "This workspace has reached its AI reply limit.")
    lease = uuid4()
    await access.session.execute(
        text("""
        INSERT INTO operix.reply_usage(workspace_id,subscription_id,generation_id,lease_id,window_start,expires_at)
        VALUES (:workspace,:subscription,:generation,:lease,:start,:expires)
        ON CONFLICT (workspace_id,generation_id) DO UPDATE SET
            subscription_id=EXCLUDED.subscription_id, window_start=EXCLUDED.window_start, lease_id=EXCLUDED.lease_id,
            expires_at=EXCLUDED.expires_at
    """),
        {
            **keys,
            "subscription": sub["id"],
            "lease": lease,
            "start": window.start,
            "expires": now + LEASE,
        },
    )
    return lease


async def settle_reply(
    access: Access, cfg: Settings, generation: UUID, lease: UUID, *, now: datetime | None = None
) -> bool:
    """Settle in the transaction that persists the reply. Abort the write when False."""
    await workspace_lock(access)
    now = now or datetime.now(UTC)
    sub = await entitled(access, cfg, now)
    row = await access.session.scalar(
        text("""
        UPDATE operix.reply_usage SET settled=true
        WHERE workspace_id=:workspace AND generation_id=:generation AND subscription_id=:subscription
            AND lease_id=:lease AND NOT settled AND expires_at>:now
        RETURNING generation_id
    """),
        {
            "workspace": access.workspace_id,
            "generation": generation,
            "subscription": sub["id"],
            "lease": lease,
            "now": now,
        },
    )
    return row is not None


async def release_reply(access: Access, generation: UUID, lease: UUID) -> None:
    await workspace_lock(access)
    await access.session.execute(
        text("""
        DELETE FROM operix.reply_usage
        WHERE workspace_id=:workspace AND generation_id=:generation AND lease_id=:lease AND NOT settled
    """),
        {"workspace": access.workspace_id, "generation": generation, "lease": lease},
    )
