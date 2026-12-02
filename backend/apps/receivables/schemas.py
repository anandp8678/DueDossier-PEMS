from datetime import date, datetime
from typing import Literal
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict, StrictStr

from apps.businesses.schemas import AuditEventOut
from apps.parties.schemas import TermsAssessmentOut

InvoiceStatus = Literal["paid", "part_paid", "not_due", "overdue"]


class InvoiceLineIn(Schema):
    model_config = ConfigDict(extra="forbid")

    description: str
    quantity: StrictStr
    rate: StrictStr
    tax_rate: StrictStr = "0"


class InvoiceCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    transaction_id: UUID
    invoice_number: str
    invoice_date: date
    lines: list[InvoiceLineIn]
    notes: str = ""


class InvoiceCorrectIn(Schema):
    model_config = ConfigDict(extra="forbid")

    invoice_number: str | None = None
    invoice_date: date | None = None
    notes: str | None = None
    correction_reason: str = ""


class CreditNoteIn(Schema):
    model_config = ConfigDict(extra="forbid")

    amount: StrictStr
    issued_on: date
    reason: str
    number: str = ""


class InvoiceLineOut(Schema):
    position: int
    description: str
    quantity: str
    rate_inr: str
    tax_rate: str
    taxable_inr: str
    tax_inr: str
    total_inr: str


class CreditNoteOut(Schema):
    id: UUID
    number: str
    issued_on: date
    amount_inr: str
    reason: str
    recorded_at: datetime


class InvoiceAllocationOut(Schema):
    payment_id: UUID
    payment_kind: str
    received_on: date
    method: str
    reference: str
    amount_inr: str
    recorded_at: datetime


class InvoiceOut(Schema):
    id: UUID
    transaction_id: UUID
    transaction_description: str
    customer_id: UUID
    customer_name: str
    invoice_number: str
    invoice_date: date
    credit_days: int
    due_date: date
    notes: str
    subtotal_inr: str
    tax_total_inr: str
    total_inr: str
    credited_inr: str
    paid_inr: str
    balance_inr: str
    status: InvoiceStatus
    part_paid: bool
    days_late: int
    recorded_at: datetime
    updated_at: datetime


class InvoiceDetailOut(InvoiceOut):
    lines: list[InvoiceLineOut]
    credit_notes: list[CreditNoteOut]
    allocations: list[InvoiceAllocationOut]
    assessment: TermsAssessmentOut


class InvoiceListOut(Schema):
    items: list[InvoiceOut]
    total: int
    total_balance_inr: str


class InvoiceHistoryOut(Schema):
    items: list[AuditEventOut]
    total: int


PaymentMethodIn = Literal["bank_transfer", "upi", "cheque", "cash"]


class PaymentAllocationIn(Schema):
    model_config = ConfigDict(extra="forbid")

    invoice_id: UUID
    amount: StrictStr


class PaymentCreateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    customer_id: UUID
    amount: StrictStr
    received_on: date
    method: PaymentMethodIn
    reference: str = ""
    notes: str = ""
    allocations: list[PaymentAllocationIn] = []


class PaymentAllocateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    allocations: list[PaymentAllocationIn]


class PaymentReverseIn(Schema):
    model_config = ConfigDict(extra="forbid")

    reason: str


class PaymentAllocationOut(Schema):
    invoice_id: UUID
    invoice_number: str
    amount_inr: str
    recorded_at: datetime


class PaymentOut(Schema):
    id: UUID
    customer_id: UUID
    customer_name: str
    kind: Literal["receipt", "reversal"]
    amount_inr: str
    received_on: date
    method: str
    reference: str
    notes: str
    recorded_at: datetime
    reverses_id: UUID | None
    reversed_by_id: UUID | None
    allocated_inr: str
    unapplied_inr: str
    allocations: list[PaymentAllocationOut]


class PaymentListOut(Schema):
    items: list[PaymentOut]
    total: int


class OverdueListOut(Schema):
    items: list[InvoiceOut]
    total: int
    total_overdue_inr: str
    as_of: date


class ReceivablesSummaryOut(Schema):
    owed_inr: str
    overdue_inr: str
    credit_inr: str
