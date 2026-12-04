import hashlib
import hmac
import re
from dataclasses import dataclass
from urllib.parse import urlsplit
from uuid import UUID

import httpx

from app.core.config import Settings
from app.core.errors import Problem

PROVIDER_ID = re.compile(r"(?:plan|sub|pay)_[a-zA-Z0-9]{1,64}")


def verify_payment(cfg: Settings, subscription: str, payment: str, signature: str) -> None:
    expected = hmac.new(
        cfg.razorpay_key_secret.get_secret_value().encode(),
        f"{payment}|{subscription}".encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise Problem(400, "invalid_signature", "The payment response could not be verified.")


@dataclass(frozen=True)
class Checkout:
    provider_id: str
    url: str | None


def available(cfg: Settings) -> None:
    if cfg.billing_mode == "disabled":
        raise Problem(503, "billing_unavailable", "Checkout is currently unavailable.")


def checkout_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = urlsplit(value)
    return (
        value if parsed.scheme == "https" and parsed.netloc in {"rzp.io", "razorpay.com"} else None
    )


async def call(
    cfg: Settings, method: str, path: str, data: dict[str, object] | None = None
) -> dict[str, object]:
    try:
        async with httpx.AsyncClient(
            base_url="https://api.razorpay.com/v1/",
            auth=(cfg.razorpay_key_id, cfg.razorpay_key_secret.get_secret_value()),
            timeout=8,
        ) as client:
            response = await client.request(method, path, json=data)
            response.raise_for_status()
            result = response.json()
        if isinstance(result, dict):
            return result
    except (httpx.HTTPError, ValueError):
        pass
    raise Problem(
        503,
        "provider_unavailable",
        "Razorpay could not confirm the operation. Check billing status before retrying.",
    )


async def create_checkout(
    cfg: Settings,
    *,
    intent: UUID,
    workspace: UUID,
    plan: str,
    amount: int,
    currency: str,
    interval: str,
) -> Checkout:
    if cfg.billing_mode == "sandbox":
        return Checkout(f"sub_{intent.hex}", None)
    if not PROVIDER_ID.fullmatch(plan) or not plan.startswith("plan_"):
        raise Problem(409, "plan_mismatch", "This plan is not configured for test checkout.")
    try:
        remote = await call(cfg, "GET", f"plans/{plan}")
    except Problem as exc:
        raise Problem(
            503, "plan_lookup_unavailable", "The test plan could not be verified. Try again."
        ) from exc
    item = remote.get("item")
    if (
        remote.get("id") != plan
        or remote.get("period") != f"{interval}ly"
        or remote.get("interval") != 1
        or not isinstance(item, dict)
        or item.get("amount") != amount
        or item.get("currency") != currency
    ):
        raise Problem(
            409, "plan_mismatch", "The Razorpay plan does not match the published price or period."
        )
    notes = {"operix_intent": str(intent), "operix_workspace": str(workspace)}
    result = await call(
        cfg,
        "POST",
        "subscriptions",
        {
            "plan_id": plan,
            "total_count": cfg.razorpay_total_count,
            "quantity": 1,
            "customer_notify": False,
            "notes": notes,
        },
    )
    identifier = result.get("id")
    url = checkout_url(result.get("short_url"))
    if (
        not isinstance(identifier, str)
        or not identifier.startswith("sub_")
        or not PROVIDER_ID.fullmatch(identifier)
        or result.get("plan_id") != plan
        or result.get("notes") != notes
    ):
        raise Problem(503, "provider_unavailable", "Razorpay could not confirm the subscription.")
    return Checkout(identifier, url)


async def cancel(cfg: Settings, subscription: str) -> None:
    if cfg.billing_mode == "sandbox":
        return
    if not subscription.startswith("sub_") or not PROVIDER_ID.fullmatch(subscription):
        raise Problem(409, "subscription_unavailable", "Subscription is unavailable.")
    result = await call(
        cfg, "POST", f"subscriptions/{subscription}/cancel", {"cancel_at_cycle_end": True}
    )
    if result.get("id") != subscription:
        raise Problem(503, "provider_unavailable", "Razorpay could not confirm the cancellation.")
