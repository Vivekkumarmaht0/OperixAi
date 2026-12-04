from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, TypeAdapter
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import Problem
from app.db.session import Access

LIVE_STATES = {"provisioning", "pending", "active", "past_due", "paused"}
FEATURES = TypeAdapter(list[str])
GRACE = timedelta(days=3)


class SubscriptionTerms(BaseModel):
    name: str
    price_minor: int
    currency: Literal["INR"]
    interval: Literal["week", "month", "year"]
    quota_reset_interval: Literal["week", "month"]
    reply_limit: int


class BillingStatus(BaseModel):
    state: str
    mode: str
    eligible: bool
    features: list[str]
    plan_name: str | None = None
    plan_id: UUID | None = None
    paid_through: datetime | None = None
    checkout_url: str | None = None
    checkout_subscription_id: str | None = None
    checkout_key_id: str | None = None
    cancelling: bool = False
    can_cancel: bool = False
    terms: SubscriptionTerms | None = None


class StartCheckout(BaseModel):
    plan_id: UUID


class VerifyPayment(BaseModel):
    razorpay_payment_id: str = Field(pattern=r"^pay_[A-Za-z0-9]{1,64}$")
    razorpay_subscription_id: str = Field(pattern=r"^sub_[A-Za-z0-9]{1,64}$")
    razorpay_signature: str = Field(pattern=r"^[a-f0-9]{64}$")


class PaidDashboard(BaseModel):
    workspace_id: UUID
    workspace_name: str
    plan_name: str
    paid_through: datetime
    generated_at: datetime
    active_agents: int | None
    agent_limit: int | None
    activity: list["DashboardActivity"]
    activity_available: bool
    alerts: list[str]


class DashboardActivity(BaseModel):
    id: UUID
    action: str
    occurred_at: datetime


@dataclass(frozen=True)
class Intent:
    id: UUID
    provider_plan: str
    amount: int
    currency: str
    interval: str


async def workspace_lock(access: Access) -> None:
    await lock_workspace_id(access.session, access.workspace_id)


async def lock_workspace_id(db: AsyncSession, workspace_id: UUID) -> None:
    await db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:workspace, 1801))"),
        {"workspace": str(workspace_id)},
    )


async def latest(access: Access, mode: str) -> dict[str, Any] | None:
    result = await access.session.execute(
        text("""SELECT * FROM operix.subscriptions WHERE workspace_id=:workspace AND mode=:mode
                 ORDER BY created_at DESC, id DESC LIMIT 1"""),
        {"workspace": access.workspace_id, "mode": mode},
    )
    row = result.mappings().first()
    return dict(row) if row else None


def eligible(row: dict[str, Any], now: datetime) -> bool:
    end = row["paid_through"]
    start = row["period_start"]
    if not isinstance(end, datetime) or not isinstance(start, datetime):
        return False
    if start > now or row["state"] == "failed":
        return False
    if row["state"] == "past_due" and not row["cancel_at_period_end"]:
        end += GRACE
    return now < end


def summarize(row: dict[str, Any] | None, cfg: Settings, owner: bool) -> BillingStatus:
    if not row:
        return BillingStatus(state="none", mode=cfg.billing_mode, eligible=False, features=[])
    now = datetime.now(UTC)
    allowed = eligible(row, now)
    state = row["state"]
    if state == "active" and row["paid_through"] is None:
        state = "pending"
    elif not allowed and row["paid_through"] is not None and now >= row["paid_through"]:
        state = "expired"
    checkout_ready = (
        owner and not allowed and state == "pending" and cfg.billing_mode == "razorpay_test"
    )
    return BillingStatus(
        state=state,
        mode=cfg.billing_mode,
        eligible=allowed,
        features=FEATURES.validate_python(row["features"]) if allowed else [],
        plan_name=row["plan_name"],
        plan_id=row["plan_id"],
        paid_through=row["paid_through"],
        terms=SubscriptionTerms(
            name=row["plan_name"],
            price_minor=row["amount_minor"],
            currency=row["currency"],
            interval=row["interval"],
            quota_reset_interval=row["quota_reset_interval"],
            reply_limit=row["reply_limit"],
        ),
        checkout_url=row["checkout_url"] if owner and state == "pending" else None,
        checkout_subscription_id=row["provider_subscription_id"] if checkout_ready else None,
        checkout_key_id=cfg.razorpay_key_id if checkout_ready else None,
        cancelling=row["cancel_requested"],
        can_cancel=owner
        and row["provider_subscription_id"] is not None
        and row["state"] in {"active", "past_due", "paused"}
        and not row["cancel_requested"],
    )


async def current(access: Access, cfg: Settings) -> BillingStatus:
    return summarize(await latest(access, cfg.billing_mode), cfg, access.role == "owner")


async def require_feature(access: Access, cfg: Settings, feature: str) -> BillingStatus:
    status = await current(access, cfg)
    if not status.eligible:
        raise Problem(402, "subscription_required", "A verified subscription is required.")
    if feature not in status.features:
        raise Problem(403, "upgrade_required", "The current plan does not include this feature.")
    return status


async def reserve(access: Access, cfg: Settings, plan_id: UUID) -> Intent | None:
    await workspace_lock(access)
    existing = await latest(access, cfg.billing_mode)
    if existing and (eligible(existing, datetime.now(UTC)) or existing["state"] in LIVE_STATES):
        if existing["plan_id"] == plan_id:
            return None
        raise Problem(
            409,
            "subscription_exists",
            "Manage the current subscription before selecting a different plan.",
        )
    # Provider modes must be separated even if a local operator changes configuration.
    active_other_mode = await access.session.scalar(
        text("""
        SELECT EXISTS (SELECT FROM operix.subscriptions WHERE workspace_id=:workspace
            AND mode<>:mode AND state IN ('provisioning','pending','active','past_due','paused'))
    """),
        {"workspace": access.workspace_id, "mode": cfg.billing_mode},
    )
    if active_other_mode:
        raise Problem(
            409, "subscription_exists", "A subscription already exists in another billing mode."
        )
    result = await access.session.execute(
        text("""
        INSERT INTO operix.subscriptions(workspace_id, plan_id, plan_name, interval, provider_plan_id,
            amount_minor, currency, features, mode, quota_reset_interval, agent_limit, reply_limit)
        SELECT :workspace, id, name, interval,
            CASE WHEN :mode='sandbox' THEN COALESCE(provider_plan_id,:sandbox_plan) ELSE provider_plan_id END,
            price_minor, currency, features, :mode, quota_reset_interval, agent_limit, reply_limit
        FROM operix.billing_plans WHERE id=:plan AND (:mode='sandbox' OR provider_plan_id IS NOT NULL)
        RETURNING id,provider_plan_id,amount_minor,currency,interval,features
    """),
        {
            "workspace": access.workspace_id,
            "plan": plan_id,
            "mode": cfg.billing_mode,
            "sandbox_plan": f"plan_{plan_id.hex}",
        },
    )
    row = result.mappings().first()
    if not row:
        raise Problem(409, "plan_unavailable", "This plan is unavailable for checkout.")
    FEATURES.validate_python(row["features"])
    return Intent(
        row["id"], row["provider_plan_id"], row["amount_minor"], row["currency"], row["interval"]
    )


async def bind_checkout(access: Access, intent: UUID, identifier: str, url: str | None) -> None:
    result = await access.session.execute(
        text("""
        UPDATE operix.subscriptions SET provider_subscription_id=:identifier, checkout_url=:url,
            state=CASE WHEN state='provisioning' THEN 'pending' ELSE state END
        WHERE workspace_id=:workspace AND id=:intent
        AND (provider_subscription_id IS NULL OR provider_subscription_id=:identifier)
        RETURNING id
    """),
        {"workspace": access.workspace_id, "intent": intent, "identifier": identifier, "url": url},
    )
    if not result.scalar_one_or_none():
        raise Problem(
            409, "checkout_conflict", "The checkout could not be matched to the workspace."
        )


async def fail_plan(access: Access, intent: UUID) -> None:
    await access.session.execute(
        text("""
        UPDATE operix.subscriptions SET state='failed'
        WHERE workspace_id=:workspace AND id=:intent AND state='provisioning'
    """),
        {"workspace": access.workspace_id, "intent": intent},
    )


async def cancellation_intent(access: Access, cfg: Settings) -> tuple[UUID, str] | None:
    await workspace_lock(access)
    row = await latest(access, cfg.billing_mode)
    if not row:
        raise Problem(404, "subscription_missing", "No subscription was found.")
    if row["cancel_requested"] or row["state"] in {"cancelled", "completed"}:
        return None
    if not summarize(row, cfg, True).can_cancel:
        raise Problem(
            409, "cancellation_unavailable", "Cancellation is unavailable for this subscription."
        )
    await update_cancel(access, row["id"], False)
    return row["id"], row["provider_subscription_id"]


async def update_cancel(access: Access, subscription: UUID, confirmed: bool) -> None:
    await access.session.execute(
        text("""
        UPDATE operix.subscriptions SET cancel_requested=true,
            cancel_at_period_end=cancel_at_period_end OR :confirmed
        WHERE workspace_id=:workspace AND id=:subscription
    """),
        {"workspace": access.workspace_id, "subscription": subscription, "confirmed": confirmed},
    )


async def dashboard(access: Access, cfg: Settings) -> PaidDashboard:
    if access.role not in {"owner", "manager", "viewer"}:
        raise Problem(403, "role_required", "Your role does not include dashboard access.")
    status = await require_feature(access, cfg, "dashboard")
    name = await access.session.scalar(
        text("SELECT name FROM operix.workspaces WHERE id=:workspace"),
        {"workspace": access.workspace_id},
    )
    assert isinstance(name, str) and status.plan_name and status.paid_through
    agents = None
    agent_limit = None
    if access.role in {"owner", "manager"}:
        agents = int(
            await access.session.scalar(
                text("SELECT count(*) FROM operix.agents WHERE workspace_id=:workspace AND active"),
                {"workspace": access.workspace_id},
            )
            or 0
        )
        subscription = await latest(access, cfg.billing_mode)
        agent_limit = subscription["agent_limit"] if subscription else None
    activities: list[DashboardActivity] = []
    if access.role == "owner":
        rows = await access.session.execute(
            text("""
            SELECT id,action,occurred_at FROM operix.audit_logs WHERE workspace_id=:workspace
            ORDER BY occurred_at DESC,id DESC LIMIT 8
        """),
            {"workspace": access.workspace_id},
        )
        activities = [DashboardActivity.model_validate(row) for row in rows.mappings()]
    alerts = []
    if status.cancelling:
        alerts.append(
            "Renewal cancellation requested. Access continues through your paid-through date."
        )
    if status.state == "past_due":
        alerts.append("Your last renewal failed. Review payment details in Billing.")
    if agents is not None and agent_limit is not None and agents >= agent_limit:
        alerts.append("All active agent slots are in use. Pause an agent to free a slot.")
    return PaidDashboard(
        workspace_id=access.workspace_id,
        workspace_name=name,
        plan_name=status.plan_name,
        paid_through=status.paid_through,
        generated_at=datetime.now(UTC),
        active_agents=agents,
        agent_limit=agent_limit,
        activity=activities,
        activity_available=access.role == "owner",
        alerts=alerts,
    )
