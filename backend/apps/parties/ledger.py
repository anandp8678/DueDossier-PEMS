"""Protocol hooks allowing Stage 3+ commerce ledgers to enrich Customer views cleanly."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol
from uuid import UUID

from apps.core.domain.msmed import PaymentTermsAssessment


@dataclass(frozen=True, slots=True)
class CustomerTransactionSummaryRow:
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
    assessment: PaymentTermsAssessment


@dataclass(frozen=True, slots=True)
class CustomerLedgerSummary:
    total_sold_inr: str = "0.00"
    transaction_count: int = 0
    past_due_count: int = 0
    transactions: list[CustomerTransactionSummaryRow] = field(default_factory=list)


class CustomerDeleteGuard(Protocol):
    """Returns True if deleting this customer would break historical transaction records."""

    def customer_has_transactions(self, business_id: UUID, customer_id: UUID) -> bool: ...


class CustomerSummaryProvider(Protocol):
    """Provides Stage 3+ transaction rollups and rows for a single customer."""

    def get_customer_summary(
        self, business_id: UUID, customer_id: UUID, *, enterprise_type: str
    ) -> CustomerLedgerSummary: ...


_delete_guards: list[CustomerDeleteGuard] = []
_summary_providers: list[CustomerSummaryProvider] = []


def register_customer_delete_guard(guard: CustomerDeleteGuard) -> None:
    if guard not in _delete_guards:
        _delete_guards.append(guard)


def register_customer_summary_provider(provider: CustomerSummaryProvider) -> None:
    if provider not in _summary_providers:
        _summary_providers.append(provider)


def clear_party_providers() -> None:
    _delete_guards.clear()
    _summary_providers.clear()


def customer_has_transactions(business_id: UUID, customer_id: UUID) -> bool:
    return any(g.customer_has_transactions(business_id, customer_id) for g in _delete_guards)


def get_customer_ledger_summary(
    business_id: UUID, customer_id: UUID, *, enterprise_type: str
) -> CustomerLedgerSummary:
    for provider in _summary_providers:
        return provider.get_customer_summary(
            business_id, customer_id, enterprise_type=enterprise_type
        )
    return CustomerLedgerSummary()
