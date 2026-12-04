"""Stage 4 providers wired into lower-layer registries (apps.parties, apps.businesses)."""

from __future__ import annotations

from datetime import date
from urllib.parse import quote
from uuid import UUID

from django.db.models import Q

from apps.businesses.workspace import (
    DashboardSummary,
    EvidenceTargetInfo,
    InvoiceContextInfo,
    SearchHit,
    Stage3Summary,
    register_evidence_target_resolver,
    register_home_provider,
    register_invoice_context_resolver,
    register_search_provider,
)
from apps.core.domain.dates import ist_today
from apps.core.domain.money import Money
from apps.parties.ledger import register_customer_delete_guard
from apps.receivables.balances import status_of, with_balances
from apps.receivables.models import Invoice, Payment, PaymentKind
from apps.receivables.overview import build_dashboard


class ReceivablesPartyGuard:
    """A customer with payments on record cannot be deleted (archive instead).

    Invoices need a transaction, which apps.commerce already guards.
    """

    def customer_has_transactions(self, business_id: UUID, customer_id: UUID) -> bool:
        return Payment.objects.filter(business_id=business_id, customer_id=customer_id).exists()


class ReceivablesWorkspaceProvider:
    """Home receivables dashboard and invoice/payment search hits."""

    def get_stage3_summary(self, business_id: UUID) -> Stage3Summary | None:
        return None  # apps.commerce provides the Stage 3 overview

    def get_dashboard_summary(self, business_id: UUID) -> DashboardSummary | None:
        return build_dashboard(business_id, ist_today())

    def search_for_business(self, business_id: UUID, query: str) -> list[SearchHit]:
        invoices = (
            Invoice.objects.for_business(business_id)
            .select_related("customer")
            .filter(Q(invoice_number__icontains=query) | Q(customer__name__icontains=query))
            .order_by("-invoice_date", "-id")[:5]
        )
        payments = (
            Payment.objects.for_business(business_id)
            .select_related("customer")
            .filter(kind=PaymentKind.RECEIPT)
            .filter(Q(reference__icontains=query))
            .order_by("-received_on", "-id")[:5]
        )
        return [
            SearchHit(
                kind="invoice",
                title=f"Invoice {inv.invoice_number} (₹{Money(inv.total).to_str()})",
                subtitle=inv.customer.name,
                path=f"/invoices/{inv.id}",
            )
            for inv in invoices
        ] + [
            SearchHit(
                kind="payment",
                title=f"Payment {p.reference} (₹{Money(p.amount).to_str()})",
                subtitle=f"{p.customer.name} · {p.received_on.isoformat()}",
                path=f"/payments?q={quote(p.reference)}",
            )
            for p in payments
        ]


_PARTY_GUARD = ReceivablesPartyGuard()
_WORKSPACE_PROVIDER = ReceivablesWorkspaceProvider()


class ReceivablesEvidenceTargetResolver:
    """Resolves invoice and payment links cleanly for apps.evidence."""

    def supports_evidence_target(self, target_type: str) -> bool:
        return target_type in ("invoice", "payment")

    def resolve_evidence_target(
        self, business_id: UUID, target_type: str, target_id: UUID
    ) -> EvidenceTargetInfo | None:
        if target_type == "invoice":
            inv = (
                Invoice.objects.for_business(business_id)
                .filter(id=target_id)
                .only("id", "invoice_number", "total")
                .first()
            )
            if inv is None:
                return None
            return EvidenceTargetInfo(
                target_type="invoice",
                target_id=inv.id,
                label=f"Invoice {inv.invoice_number} (₹{Money(inv.total).to_str()})",
                path=f"/invoices/{inv.id}",
            )
        if target_type == "payment":
            pay = (
                Payment.objects.for_business(business_id)
                .select_related("customer")
                .filter(id=target_id)
                .first()
            )
            if pay is None:
                return None
            ref = f" · {pay.reference}" if pay.reference else ""
            return EvidenceTargetInfo(
                target_type="payment",
                target_id=pay.id,
                label=f"{pay.get_kind_display()} ₹{Money(pay.amount).to_str()}{ref}",
                path="/payments",
            )
        return None


_EVIDENCE_RESOLVER = ReceivablesEvidenceTargetResolver()


class ReceivablesInvoiceContextResolver:
    """Provides tenant-scoped invoice balance/days-late facts to Stage 6 communications."""

    def resolve_invoice_context(
        self, business_id: UUID, invoice_id: UUID, *, today: date | None = None
    ) -> InvoiceContextInfo | None:
        inv = (
            with_balances(Invoice.objects.for_business(business_id))
            .select_related("customer")
            .filter(id=invoice_id)
            .first()
        )
        if inv is None:
            return None
        st = status_of(inv, today or ist_today())
        return InvoiceContextInfo(
            id=inv.id,
            customer_id=inv.customer_id,
            customer_name=inv.customer.name,
            invoice_number=inv.invoice_number,
            invoice_date=inv.invoice_date,
            due_date=inv.due_date,
            total_inr=Money(inv.total).to_str(),
            balance_inr=st.balance.to_str(),
            days_late=st.days_late,
        )


_INVOICE_CONTEXT_RESOLVER = ReceivablesInvoiceContextResolver()


def install_receivables_providers() -> None:
    """Register Stage 4 providers idempotently."""
    register_customer_delete_guard(_PARTY_GUARD)
    register_home_provider(_WORKSPACE_PROVIDER)
    register_search_provider(_WORKSPACE_PROVIDER)
    register_evidence_target_resolver(_EVIDENCE_RESOLVER)
    register_invoice_context_resolver(_INVOICE_CONTEXT_RESOLVER)
