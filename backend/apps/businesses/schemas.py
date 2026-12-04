from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from ninja import Schema
from pydantic import ConfigDict


class BusinessOut(Schema):
    id: UUID
    name: str
    enterprise_type: str
    gstin: str
    udyam_number: str
    recorded_at: datetime
    updated_at: datetime


class BusinessUpdateIn(Schema):
    model_config = ConfigDict(extra="forbid")

    name: str | None = None
    enterprise_type: str | None = None
    gstin: str | None = None
    udyam_number: str | None = None


class StageCapabilitiesOut(Schema):
    parties: bool
    commerce: bool
    receivables: bool
    evidence: bool
    communications: bool = False
    cases: bool
    reporting: bool


class OnboardingOut(Schema):
    has_business_details: bool
    has_customers: bool
    has_transactions: bool
    customer_count: int
    transaction_count: int


class Stage3CustomerItemOut(Schema):
    id: UUID
    name: str
    subtitle: str


class Stage3TransactionItemOut(Schema):
    id: UUID
    customer_name: str
    reference: str
    amount_inr: str
    due_date: str
    is_overdue: bool


class Stage3SummaryOut(Schema):
    customers: list[Stage3CustomerItemOut]
    upcoming_transactions: list[Stage3TransactionItemOut]
    customer_count: int
    transaction_count: int


class AgeingBucketOut(Schema):
    label: str
    amount_inr: str
    count: int
    key: str = ""


class OverdueItemOut(Schema):
    id: UUID
    customer_name: str
    reference: str
    due_date: str
    days_overdue: int
    amount_inr: str


class TopDebtorOut(Schema):
    customer_id: UUID
    customer_name: str
    balance_inr: str
    overdue_inr: str


class DashboardSummaryOut(Schema):
    total_owed_inr: str
    total_overdue_inr: str
    ageing_buckets: list[AgeingBucketOut]
    overdue_items: list[OverdueItemOut]
    due_this_week_inr: str = "0.00"
    received_last_30_days_inr: str = "0.00"
    top_debtors: list[TopDebtorOut] = []


class BusinessHomeOut(Schema):
    mode: Literal["onboarding", "stage3_overview", "stage4_dashboard"]
    business: BusinessOut
    capabilities: StageCapabilitiesOut
    onboarding: OnboardingOut
    stage3: Stage3SummaryOut | None = None
    dashboard: DashboardSummaryOut | None = None


class SearchHitOut(Schema):
    kind: str
    title: str
    subtitle: str
    path: str


class WorkspaceSearchOut(Schema):
    query: str
    items: list[SearchHitOut]
    total: int


class AuditEventOut(Schema):
    id: UUID
    action: str
    target_type: str
    target_id: UUID | None
    actor_email: str
    summary: str
    changes: dict[str, Any]
    request_id: str
    recorded_at: datetime


class AuditListOut(Schema):
    items: list[AuditEventOut]
    total: int
