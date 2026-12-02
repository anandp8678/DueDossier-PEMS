from datetime import datetime
from typing import Self
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict

from apps.core.domain.msmed import PaymentTermsAssessment


class ContactIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str
    phone: str = ""
    email: str = ""
    address: str = ""
    role: str = ""
    is_primary: bool = False


class ContactUpdateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    role: str | None = None
    is_primary: bool | None = None


class ContactOut(Schema):
    id: UUID
    customer_id: UUID
    name: str
    phone: str
    email: str
    address: str
    role: str
    is_primary: bool
    recorded_at: datetime
    updated_at: datetime


class CustomerCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str
    gstin: str = ""
    pan: str = ""
    notes: str = ""
    initial_contact: ContactIn | None = None


class CustomerUpdateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    gstin: str | None = None
    pan: str | None = None
    notes: str | None = None


class TermsAssessmentOut(Schema):
    credit_days: int
    terms_written: bool
    agreed_due_date: str
    msmed_applies: bool
    legal_cap_days: int | None
    legal_limit_date: str | None
    exceeds_legal_cap: bool
    days_over_cap: int
    is_past_due: bool
    days_past_due: int
    is_past_legal_limit: bool
    notice: str

    @classmethod
    def from_assessment(cls, a: PaymentTermsAssessment) -> Self:
        return cls(
            credit_days=a.credit_days,
            terms_written=a.terms_written,
            agreed_due_date=a.agreed_due_date.isoformat(),
            msmed_applies=a.msmed_applies,
            legal_cap_days=a.legal_cap_days,
            legal_limit_date=a.legal_limit_date.isoformat() if a.legal_limit_date else None,
            exceeds_legal_cap=a.exceeds_legal_cap,
            days_over_cap=a.days_over_cap,
            is_past_due=a.is_past_due,
            days_past_due=a.days_past_due,
            is_past_legal_limit=a.is_past_legal_limit,
            notice=a.notice,
        )


class CustomerTransactionSummaryOut(Schema):
    id: UUID
    description: str
    reference_number: str
    amount_inr: str
    occurred_on: str
    recorded_at: str
    updated_at: str
    credit_days: int
    terms_written: bool
    due_date: str
    assessment: TermsAssessmentOut


class CustomerListItemOut(Schema):
    id: UUID
    name: str
    gstin: str
    pan: str
    notes: str
    is_archived: bool
    archived_at: datetime | None
    primary_contact: ContactOut | None
    contact_count: int
    recorded_at: datetime
    updated_at: datetime


class CustomerListOut(Schema):
    items: list[CustomerListItemOut]
    total: int


class CustomerDetailOut(Schema):
    id: UUID
    name: str
    gstin: str
    pan: str
    notes: str
    is_archived: bool
    archived_at: datetime | None
    contacts: list[ContactOut]
    total_sold_inr: str
    transaction_count: int
    past_due_count: int
    transactions: list[CustomerTransactionSummaryOut]
    can_delete: bool
    recorded_at: datetime
    updated_at: datetime
