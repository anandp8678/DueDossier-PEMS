"""Stage 4 providers wired into lower-layer registries (apps.parties, apps.businesses)."""

from __future__ import annotations

from uuid import UUID

from apps.parties.ledger import register_customer_delete_guard
from apps.receivables.models import Payment


class ReceivablesPartyGuard:
    """A customer with payments on record cannot be deleted (archive instead).

    Invoices need a transaction, which apps.commerce already guards.
    """

    def customer_has_transactions(self, business_id: UUID, customer_id: UUID) -> bool:
        return Payment.objects.filter(business_id=business_id, customer_id=customer_id).exists()


_PARTY_GUARD = ReceivablesPartyGuard()


def install_receivables_providers() -> None:
    """Register Stage 4 providers idempotently."""
    register_customer_delete_guard(_PARTY_GUARD)
