"""Recover confirmed subscription charges when webhook delivery is delayed."""
import json
from sqlalchemy import text

from app.core.config import Settings
from app.core.errors import Problem
from app.db.session import Access

from . import provider, service, webhook


async def refresh(access: Access, cfg: Settings) -> service.BillingStatus:
    row = await service.latest(access, cfg.billing_mode)
    status = service.summarize(row, cfg, access.role == "owner")
    if (
        cfg.billing_mode != "razorpay_test"
        or access.role != "owner"
        or status.eligible
        or status.state not in {"pending", "past_due"}
        or not row
        or not row["provider_subscription_id"]
    ):
        return status
    identifier = row["provider_subscription_id"]
    try:
        subscription = await provider.call(cfg, "GET", f"subscriptions/{identifier}")
        if (
            subscription.get("id") != identifier
            or subscription.get("plan_id") != row["provider_plan_id"]
            or subscription.get("status") not in {"active", "authenticated"}
            or subscription.get("notes") != {
                "operix_intent": str(row["id"]),
                "operix_workspace": str(access.workspace_id),
            }
        ):
            return status
        invoices = await provider.call(cfg, "GET", f"invoices?subscription_id={identifier}&count=10")
        items = invoices.get("items")
        if not isinstance(items, list):
            return status
        for invoice in items:
            if (
                not isinstance(invoice, dict)
                or invoice.get("subscription_id") != identifier
                or invoice.get("status") != "paid"
                or invoice.get("amount_paid") != row["amount_minor"]
                or invoice.get("currency") != row["currency"]
                or type(invoice.get("billing_start")) is not int
                or type(invoice.get("billing_end")) is not int
                or type(invoice.get("paid_at")) is not int
            ):
                continue
            payment_id = invoice.get("payment_id")
            if not isinstance(payment_id, str) or not provider.PROVIDER_ID.fullmatch(payment_id):
                continue
            payment = await provider.call(cfg, "GET", f"payments/{payment_id}")
            if (
                payment.get("id") != payment_id
                or payment.get("invoice_id") != invoice.get("id")
                or payment.get("status") != "captured"
                or payment.get("amount") != row["amount_minor"]
                or payment.get("currency") != row["currency"]
            ):
                continue
            # Reuse the charge validation, tenant mapping, locking and event deduplication.
            payload = {
                "event": "subscription.charged",
                "account_id": cfg.razorpay_account_id,
                "created_at": invoice["paid_at"],
                "payload": {
                    "subscription": {"entity": {
                        **subscription,
                        "current_start": invoice["billing_start"],
                        "current_end": invoice["billing_end"],
                    }},
                    "payment": {"entity": payment},
                },
            }
            event = webhook.Event.model_validate(payload)
            # HTTP Basic authentication to Razorpay establishes the source here.
            # Webhook requests continue to require their independent HMAC signature.
            webhook.capture(
                event,
                webhook.Subscription.model_validate(event.payload["subscription"]["entity"]),
                row,
            )
            # Enter the same database evidence context as the webhook only after
            # validating the authenticated provider response.
            async with access.session.begin_nested():
                await access.session.execute(text("SELECT set_config('app.actor_id','',true)"))
                await webhook.apply_event(
                    access.session, json.dumps(payload, sort_keys=True).encode(), event, cfg
                )
                await access.session.execute(
                    text("SELECT set_config('app.actor_id',:actor,true)"),
                    {"actor": str(access.identity.id)},
                )
            return await service.current(access, cfg)
    except Problem as error:
        if error.code != "provider_unavailable":
            raise
        # A temporary provider outage leaves access pending for a later retry.
    return status
