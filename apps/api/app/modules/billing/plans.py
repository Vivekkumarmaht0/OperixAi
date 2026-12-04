from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlalchemy import text

Limit = Annotated[int, Field(strict=True, ge=0, le=9_007_199_254_740_991)]


class PlanLimits(BaseModel):
    agents: Limit
    team_members: Limit
    ai_messages: Limit
    ai_tokens: Limit
    integrations: Limit
    knowledge_bytes: Limit


class PublicPlan(BaseModel):
    id: UUID
    code: str
    name: str
    interval: Literal["week", "month", "year"]
    price_minor: int
    currency: Literal["INR"]
    limits: PlanLimits
    quota_reset_interval: Literal["week", "month"]
    checkout_available: bool


router = APIRouter(prefix="/api/v1/plans")


@router.get("", operation_id="listPlans")
async def list_plans(request: Request) -> list[PublicPlan]:
    async with request.app.state.sessions() as db:
        rows = await db.execute(
            text("SELECT * FROM operix.public_plans ORDER BY price_minor, code, interval")
        )
        mode = request.app.state.config.billing_mode
        return [
            PublicPlan.model_validate(
                dict(
                    row,
                    checkout_available=mode == "sandbox"
                    or (mode == "razorpay_test" and row["provider_configured"]),
                )
            )
            for row in rows.mappings()
        ]
