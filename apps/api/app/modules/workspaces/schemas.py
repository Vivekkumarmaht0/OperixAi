from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr

Role = Literal["owner", "manager", "support", "viewer"]
StaffRole = Literal["manager", "support", "viewer"]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Profile(Payload):
    name: str = Field(min_length=1, max_length=100)


class Workspace(Profile):
    id: UUID
    slug: str
    timezone: str
    currency: str
    role: Role


class Member(BaseModel):
    user_id: UUID
    role: Role


class Invite(Payload):
    email: EmailStr
    role: StaffRole


class InviteCode(BaseModel):
    code: str
    expires_at: datetime


class Redeem(Payload):
    token: str = Field(pattern=r"^[0-9a-f]{64}$")


class AuditEvent(BaseModel):
    id: UUID
    action: str
    resource_type: str
    resource_id: UUID
    occurred_at: datetime


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: SecretStr = Field(max_length=512)


class Token(BaseModel):
    access_token: str
    expires_in: int = 1800
