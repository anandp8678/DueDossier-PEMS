from datetime import datetime
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict


class SignupIn(Schema):
    model_config = ConfigDict(extra="forbid")

    email: str
    password: str
    business_name: str
    enterprise_type: str
    gstin: str = ""
    udyam_number: str = ""


class LoginIn(Schema):
    model_config = ConfigDict(extra="forbid")

    email: str
    password: str


class UserOut(Schema):
    id: UUID
    email: str
    role: str
    recorded_at: datetime


class SessionBusinessOut(Schema):
    id: UUID
    name: str
    enterprise_type: str
    gstin: str
    udyam_number: str
    recorded_at: datetime
    updated_at: datetime


class AuthSessionOut(Schema):
    user: UserOut
    business: SessionBusinessOut
