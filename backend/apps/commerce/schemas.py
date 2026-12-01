from datetime import date, datetime
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict, StrictStr

from apps.businesses.schemas import AuditEventOut
from apps.parties.schemas import TermsAssessmentOut


class TransactionCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    customer_id: UUID
    description: str
    reference_number: str = ""
    amount: StrictStr
    occurred_on: date
    credit_days: int
    terms_written: bool = False


class TransactionCorrectIn(Schema):
    model_config = ConfigDict(extra="forbid")

    description: str | None = None
    reference_number: str | None = None
    amount: StrictStr | None = None
    occurred_on: date | None = None
    credit_days: int | None = None
    terms_written: bool | None = None
    correction_reason: str = ""


class TransactionOut(Schema):
    id: UUID
    customer_id: UUID
    customer_name: str
    customer_archived: bool
    description: str
    reference_number: str
    amount_inr: str
    occurred_on: date
    recorded_at: datetime
    updated_at: datetime
    credit_days: int
    terms_written: bool
    due_date: date
    assessment: TermsAssessmentOut


class TransactionListOut(Schema):
    items: list[TransactionOut]
    total: int
    total_amount_inr: str
    past_due_count: int


class TransactionHistoryOut(Schema):
    items: list[AuditEventOut]
    total: int
