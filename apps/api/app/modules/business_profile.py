"""Owner-managed workspace profile and resumable onboarding progress."""

import json
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl
from sqlalchemy import text

from app.core.errors import Problem
from app.db.session import Access
from app.modules.workspaces.routes import Owner
from app.modules.workspaces.service import audit, rename

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}/business-profile")


class BusinessDetails(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    website_url: HttpUrl | None = None
    industry: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=3000)
    business_email: EmailStr | None = None
    business_phone: str | None = Field(default=None, max_length=40)
    business_location: str | None = Field(default=None, max_length=300)
    products_services: str | None = Field(default=None, max_length=5000)
    target_customers: str | None = Field(default=None, max_length=1000)
    business_goals: str | None = Field(default=None, max_length=2000)
    preferred_language: str | None = Field(default=None, max_length=80)
    working_hours: str | None = Field(default=None, max_length=500)


class SaveBusinessProfile(BusinessDetails):
    business_name: str = Field(min_length=1, max_length=100)
    step: int = Field(ge=1, le=4)
    revision: int = Field(ge=0)
    complete: bool = False


class BusinessProfile(BusinessDetails):
    workspace_id: UUID
    business_name: str
    step: int
    revision: int
    completed_at: datetime | None
    updated_at: datetime


async def read(access: Access) -> BusinessProfile:
    row = (
        (
            await access.session.execute(
                text("""SELECT w.id AS workspace_id,w.name AS business_name,
                    COALESCE(p.data,'{}'::jsonb) AS data,COALESCE(p.step,1) AS step,
                    COALESCE(p.revision,0) AS revision,p.completed_at,
                    COALESCE(p.updated_at,w.created_at) AS updated_at
                FROM operix.workspaces w LEFT JOIN operix.business_profiles p
                    ON p.workspace_id=w.id WHERE w.id=:w"""),
                {"w": access.workspace_id},
            )
        )
        .mappings()
        .one()
    )
    values = dict(row)
    details = values.pop("data")
    return BusinessProfile.model_validate({**values, **details})


@router.get("", operation_id="getBusinessProfile")
async def get_profile(access: Owner) -> BusinessProfile:
    return await read(access)


@router.patch("", operation_id="saveBusinessProfile")
async def save_profile(
    body: SaveBusinessProfile, access: Owner, request: Request
) -> BusinessProfile:
    await access.session.execute(
        text("""INSERT INTO operix.business_profiles(workspace_id)
                VALUES (:w) ON CONFLICT (workspace_id) DO NOTHING"""),
        {"w": access.workspace_id},
    )
    details = body.model_dump(
        mode="json", exclude={"business_name", "step", "revision", "complete"}
    )
    updated = await access.session.scalar(
        text("""UPDATE operix.business_profiles SET data=CAST(:data AS jsonb),step=:step,
                    completed_at=CASE WHEN :complete THEN COALESCE(completed_at,now())
                        ELSE completed_at END,
                    revision=revision+1,updated_at=now()
                WHERE workspace_id=:w AND revision=:revision RETURNING revision"""),
        {
            "w": access.workspace_id,
            "data": json.dumps(details),
            "step": body.step,
            "complete": body.complete,
            "revision": body.revision,
        },
    )
    if updated is None:
        raise Problem(409, "profile_changed", "Business details changed. Reload before saving.")
    existing_name = await access.session.scalar(
        text("SELECT name FROM operix.workspaces WHERE id=:w"), {"w": access.workspace_id}
    )
    if existing_name != body.business_name:
        await rename(access, body.business_name, request.state.request_id)
    await audit(
        access, "business_profile.saved", "workspace", access.workspace_id, request.state.request_id
    )
    return await read(access)
