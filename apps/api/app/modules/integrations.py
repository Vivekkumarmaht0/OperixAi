"""Read-only integration capability and workspace health inventory."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel
from sqlalchemy import text

from app.core.errors import Problem
from app.modules.billing.service import current
from app.modules.workspaces.routes import Scoped

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/integrations")


class Connection(BaseModel):
    code: str
    state: Literal["available", "test_configured", "sandbox", "not_available"]
    detail: str
    last_activity_at: datetime | None = None
    item_count: int | None = None


class IntegrationOverview(BaseModel):
    workspace_eligible: bool
    connections: list[Connection]


@router.get("", operation_id="getIntegrationOverview")
async def overview(request: Request, access: Scoped) -> IntegrationOverview:
    if access.role != "owner":
        raise Problem(
            403, "owner_required", "Only a workspace owner can view integration settings."
        )
    website = (
        (
            await access.session.execute(
                text("""SELECT count(*) AS total,max(updated_at) AS latest
                FROM operix.knowledge_sources WHERE workspace_id=:workspace AND kind='website'"""),
                {"workspace": access.workspace_id},
            )
        )
        .mappings()
        .one()
    )
    billing = (
        (
            await access.session.execute(
                text("""SELECT state,last_event_at FROM operix.subscriptions
                WHERE workspace_id=:workspace AND mode=:mode
                ORDER BY created_at DESC,id DESC LIMIT 1"""),
                {"workspace": access.workspace_id, "mode": request.app.state.config.billing_mode},
            )
        )
        .mappings()
        .first()
    )
    mode = request.app.state.config.billing_mode
    billing_state: Literal["test_configured", "sandbox", "not_available"] = (
        "test_configured"
        if mode == "razorpay_test"
        else "sandbox"
        if mode == "sandbox"
        else "not_available"
    )
    if billing:
        billing_detail = f"Platform subscription billing: {billing['state'].replace('_', ' ')}."
    elif billing_state == "test_configured":
        billing_detail = "Platform subscription billing is configured for test checkout."
    elif billing_state == "sandbox":
        billing_detail = "Local simulated billing only."
    else:
        billing_detail = "Platform subscription billing is unavailable."
    subscription = await current(access, request.app.state.config)
    return IntegrationOverview(
        workspace_eligible=subscription.eligible,
        connections=[
            Connection(
                code="website_content",
                state="available",
                detail="Import individual public HTTPS pages into the Knowledge Base.",
                last_activity_at=website["latest"],
                item_count=website["total"],
            ),
            Connection(
                code="razorpay_billing",
                state=billing_state,
                detail=billing_detail,
                last_activity_at=billing["last_event_at"] if billing else None,
            ),
            *[
                Connection(
                    code=code,
                    state="not_available",
                    detail="Provider connection is not implemented.",
                )
                for code in (
                    "whatsapp",
                    "instagram",
                    "facebook",
                    "shopify",
                    "woocommerce",
                    "razorpay_merchant",
                    "google_sheets",
                    "google_calendar",
                    "email",
                    "custom_api",
                    "webhooks",
                )
            ],
        ],
    )
