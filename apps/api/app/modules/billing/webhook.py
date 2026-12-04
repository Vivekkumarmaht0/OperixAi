import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import Problem

from .provider import available
from .service import lock_workspace_id

STATES = {
    "authenticated": ("pending", 0),
    "activated": ("active", 1),
    "resumed": ("active", 1),
    "charged": ("active", 2),
    "pending": ("past_due", 3),
    "halted": ("past_due", 3),
    "paused": ("paused", 4),
    "completed": ("completed", 5),
    "cancelled": ("cancelled", 6),
    "expired": ("failed", 6),
}
TERMINAL = {"cancelled", "completed", "failed"}
DAYS = {"week": (6, 8), "month": (27, 32), "year": (364, 367)}


class Event(BaseModel):
    event: str
    account_id: str
    created_at: int = Field(strict=True, ge=0, le=4_000_000_000)
    payload: dict[str, dict[str, dict[str, Any]]]


class Subscription(BaseModel):
    id: str = Field(pattern=r"^sub_[A-Za-z0-9]{1,64}$")
    plan_id: str = Field(pattern=r"^plan_[A-Za-z0-9]{1,64}$")
    current_start: int | None = Field(default=None, strict=True, ge=0, le=4_000_000_000)
    current_end: int | None = Field(default=None, strict=True, ge=0, le=4_000_000_000)
    start_at: int | None = Field(default=None, strict=True, ge=0, le=4_000_000_000)
    notes: dict[str, str] | list[object] = Field(default_factory=dict)


class CapturedPayment(BaseModel):
    id: str = Field(pattern=r"^pay_[A-Za-z0-9]{1,64}$")
    status: str
    captured: bool | int | str
    amount: int = Field(strict=True)
    currency: str
    subscription_id: str | None = None


def invalid() -> Problem:
    return Problem(400, "billing_event_invalid", "Billing event is invalid.")


def decode(raw: bytes, signature: str, cfg: Settings) -> Event:
    available(cfg)
    local = cfg.billing_mode == "sandbox"
    secret = cfg.sandbox_billing_secret if local else cfg.razorpay_webhook_secret
    digest = hmac.new(secret.get_secret_value().encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(digest.encode(), signature.encode()):
        raise Problem(401, "invalid_signature", "Webhook signature is invalid.")
    try:
        event = Event.model_validate_json(raw)
    except ValidationError as exc:
        raise invalid() from exc
    if event.account_id != ("acc_sandbox" if local else cfg.razorpay_account_id):
        raise invalid()
    if datetime.fromtimestamp(event.created_at, UTC) > datetime.now(UTC) + timedelta(minutes=5):
        raise invalid()
    return event


def capture(event: Event, sub: Subscription, row: dict[str, Any]) -> tuple[str, datetime, datetime]:
    try:
        payment = CapturedPayment.model_validate(event.payload.get("payment", {}).get("entity"))
    except ValidationError as exc:
        raise invalid() from exc
    if (
        payment.status != "captured"
        or payment.captured not in (True, 1, "1")
        or payment.amount != row["amount_minor"]
        or payment.currency != row["currency"]
        or payment.subscription_id not in {None, sub.id}
        or sub.current_start is None
        or sub.current_end is None
    ):
        raise invalid()
    start, end = sub.current_start, sub.current_end
    min_days, max_days = DAYS[row["interval"]]
    if not min_days * 86400 <= end - start <= max_days * 86400:
        raise invalid()
    return payment.id, datetime.fromtimestamp(start, UTC), datetime.fromtimestamp(end, UTC)


async def apply_event(db: AsyncSession, raw: bytes, event: Event, cfg: Settings) -> None:
    prefix, _, kind = event.event.partition(".")
    if prefix != "subscription" or kind not in STATES:
        return
    try:
        sub = Subscription.model_validate(event.payload.get("subscription", {}).get("entity"))
        notes = sub.notes if isinstance(sub.notes, dict) else {}
        intent = UUID(notes["operix_intent"]) if "operix_intent" in notes else None
    except (ValidationError, ValueError) as exc:
        raise invalid() from exc
    await db.execute(
        text(
            "SELECT set_config('app.billing_provider',:provider,true), "
            "set_config('app.billing_intent',:intent,true)"
        ),
        {"provider": sub.id, "intent": str(intent) if intent else ""},
    )
    found = (
        (
            await db.execute(
                text("SELECT * FROM operix.billing_scope(:provider,:intent)"),
                {"provider": sub.id, "intent": intent},
            )
        )
        .mappings()
        .first()
    )
    if not found:
        # The provider account can also contain subscriptions created by other apps.
        if intent:
            raise Problem(503, "billing_event_unmapped", "Billing event could not be mapped yet.")
        return
    keys = {"workspace": found["workspace_id"], "intent": found["id"]}
    await lock_workspace_id(db, keys["workspace"])
    await db.execute(
        text(
            "SELECT set_config('app.workspace_id',:workspace,true), "
            "set_config('app.billing_intent',:intent,true)"
        ),
        {key: str(value) for key, value in keys.items()},
    )
    row = dict(
        (
            await db.execute(
                text("""SELECT * FROM operix.subscriptions
        WHERE workspace_id=:workspace AND id=:intent FOR UPDATE"""),
                keys,
            )
        )
        .mappings()
        .one()
    )
    if (
        row["provider_plan_id"] != sub.plan_id
        or row["mode"] != cfg.billing_mode
        or row["provider_subscription_id"] not in {None, sub.id}
        or intent != keys["intent"]
        or notes.get("operix_workspace") != str(keys["workspace"])
    ):
        raise invalid()

    occurred = datetime.fromtimestamp(event.created_at, UTC)
    state, rank = STATES[kind]
    last_event = row["last_event_at"]
    previous_terminal = row["state"] in TERMINAL
    newer = last_event is None or (occurred, rank) > (last_event, row["last_event_rank"])
    payment_id, start, end = capture(event, sub, row) if kind == "charged" else (None, None, None)
    can_extend = end is not None and (
        not previous_terminal or (last_event is not None and occurred <= last_event)
    )
    anchor = start if can_extend else None
    if anchor is not None and sub.start_at and sub.start_at <= anchor.timestamp():
        anchor = datetime.fromtimestamp(sub.start_at, UTC)
    inserted = await db.execute(
        text("""
        INSERT INTO operix.billing_events(workspace_id,subscription_id,digest,provider_payment_id,
            kind,occurred_at,cycle_start,cycle_end)
        VALUES (:workspace,:intent,:digest,:payment,:kind,:occurred,:cycle_start,:cycle_end)
        ON CONFLICT DO NOTHING
    """),
        {
            **keys,
            "digest": hashlib.sha256(raw).hexdigest(),
            "payment": payment_id,
            "kind": kind,
            "occurred": occurred,
            "cycle_start": start if can_extend else None,
            "cycle_end": end if can_extend else None,
        },
    )
    if getattr(inserted, "rowcount", 0) == 0:
        return
    update_state = newer and not previous_terminal
    if not can_extend or (row["paid_through"] is not None and row["paid_through"] >= end):
        start, end = row["period_start"], row["paid_through"]
    elif row["paid_through"] is not None and start is not None and row["paid_through"] >= start:
        start = min(start, row["period_start"])
    await db.execute(
        text("""
        UPDATE operix.subscriptions SET provider_subscription_id=:provider,
            state=:state, last_event_at=:last_event, last_event_rank=:rank,
            period_start=:start, paid_through=:end, quota_anchor=COALESCE(quota_anchor,:anchor),
            cancel_at_period_end=cancel_at_period_end OR :cancelled
        WHERE workspace_id=:workspace AND id=:intent
    """),
        {
            **keys,
            "provider": sub.id,
            "state": state if update_state else row["state"],
            "last_event": occurred if update_state else last_event,
            "rank": rank if update_state else row["last_event_rank"],
            "start": start,
            "end": end,
            "anchor": anchor,
            "cancelled": update_state and kind == "cancelled",
        },
    )
