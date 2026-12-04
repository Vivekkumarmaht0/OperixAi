from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, Request, Response

from app.core.errors import Problem
from app.db.session import authorize, transaction
from app.modules.workspaces.routes import Actor, Database, Scoped
from app.modules.workspaces.service import list_workspaces
from pydantic import BaseModel

from . import provider, quotas, reconciliation, service, webhook
from .service import BillingStatus, PaidDashboard, StartCheckout, VerifyPayment

router = APIRouter(prefix="/api/v1")


class AccountHome(BaseModel):
    paid_workspace_id: UUID | None


@router.get("/account/home", operation_id="getAccountHome")
async def account_home(request: Request, db: Database, actor: Actor) -> AccountHome:
    cfg = request.app.state.config
    for membership in await list_workspaces(db):
        access = await authorize(db, actor, membership.id)
        if (await service.current(access, cfg)).eligible:
            return AccountHome(paid_workspace_id=membership.id)
    return AccountHome(paid_workspace_id=None)


@router.get("/workspaces/{workspace_id}/billing", operation_id="getBilling")
async def get_billing(request: Request, access: Scoped) -> BillingStatus:
    return await reconciliation.refresh(access, request.app.state.config)


@router.get("/workspaces/{workspace_id}/billing/usage", operation_id="getQuotaUsage")
async def get_quota_usage(request: Request, access: Scoped) -> quotas.QuotaUsage:
    if access.role not in {"owner", "manager"}:
        raise Problem(403, "role_required", "Your role does not include plan usage access.")
    return await quotas.usage(access, request.app.state.config)


@router.get("/workspaces/{workspace_id}/dashboard", operation_id="getPaidDashboard")
async def get_dashboard(request: Request, access: Scoped) -> PaidDashboard:
    return await service.dashboard(access, request.app.state.config)


@router.post("/workspaces/{workspace_id}/billing/checkout", operation_id="startCheckout")
async def start_checkout(
    request: Request, workspace_id: UUID, body: StartCheckout, actor: Actor
) -> BillingStatus:
    cfg = request.app.state.config
    factory = request.app.state.sessions
    async with transaction(factory, actor) as db:
        access = await authorize(db, actor, workspace_id, owner=True)
        provider.available(cfg)
        intent = await service.reserve(access, cfg, body.plan_id)
        if intent is None:
            return await service.current(access, cfg)

    try:
        checkout = await provider.create_checkout(
            cfg,
            intent=intent.id,
            workspace=workspace_id,
            plan=intent.provider_plan,
            amount=intent.amount,
            currency=intent.currency,
            interval=intent.interval,
        )
    except Problem as error:
        if error.code in {"plan_mismatch", "plan_lookup_unavailable"}:
            async with transaction(factory, actor) as db:
                access = await authorize(db, actor, workspace_id, owner=True)
                await service.fail_plan(access, intent.id)
        raise

    async with transaction(factory, actor) as db:
        access = await authorize(db, actor, workspace_id, owner=True)
        await service.bind_checkout(access, intent.id, checkout.provider_id, checkout.url)
        return await service.current(access, cfg)


@router.post("/workspaces/{workspace_id}/billing/verify", operation_id="verifyCheckout")
async def verify_checkout(request: Request, body: VerifyPayment, access: Scoped) -> BillingStatus:
    cfg = request.app.state.config
    if access.role != "owner":
        raise Problem(403, "role_required", "Only the workspace owner can verify checkout.")
    row = await service.latest(access, cfg.billing_mode)
    subscription = row["provider_subscription_id"] if row else None
    if (
        subscription is None
        or subscription != body.razorpay_subscription_id
        or cfg.billing_mode != "razorpay_test"
    ):
        raise Problem(409, "checkout_conflict", "The payment does not match this workspace checkout.")
    provider.verify_payment(cfg, subscription, body.razorpay_payment_id, body.razorpay_signature)
    return await reconciliation.refresh(access, cfg)


@router.post("/workspaces/{workspace_id}/billing/cancel", operation_id="cancelSubscription")
async def cancel_subscription(request: Request, workspace_id: UUID, actor: Actor) -> BillingStatus:
    cfg = request.app.state.config
    factory = request.app.state.sessions
    async with transaction(factory, actor) as db:
        access = await authorize(db, actor, workspace_id, owner=True)
        provider.available(cfg)
        intent = await service.cancellation_intent(access, cfg)
        if intent is None:
            return await service.current(access, cfg)

    subscription, identifier = intent
    await provider.cancel(cfg, identifier)
    async with transaction(factory, actor) as db:
        access = await authorize(db, actor, workspace_id, owner=True)
        await service.update_cancel(access, subscription, True)
        return await service.current(access, cfg)


@router.post("/webhooks/razorpay/billing", status_code=204, include_in_schema=False)
async def razorpay_billing(
    request: Request, signature: Annotated[str, Header(alias="X-Razorpay-Signature")] = ""
) -> Response:
    cfg = request.app.state.config
    raw = await request.body()
    event = webhook.decode(raw, signature, cfg)
    async with request.app.state.sessions.begin() as db:
        await webhook.apply_event(db, raw, event, cfg)
    return Response(status_code=204)
