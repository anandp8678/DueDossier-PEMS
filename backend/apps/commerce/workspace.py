"""Stage 3 providers wired into apps.businesses.workspace and apps.parties.ledger."""

from __future__ import annotations

from uuid import UUID

from django.db.models import Q

from apps.businesses.workspace import (
    DashboardSummary,
    EvidenceTargetInfo,
    SearchHit,
    Stage3CustomerPreview,
    Stage3Summary,
    Stage3TransactionDue,
    register_evidence_target_resolver,
    register_home_provider,
    register_search_provider,
)
from apps.commerce.models import SaleTransaction
from apps.core.domain.dates import ist_today
from apps.core.domain.money import Money
from apps.core.domain.msmed import assess_payment_terms
from apps.parties.ledger import (
    CustomerLedgerSummary,
    CustomerTransactionSummaryRow,
    register_customer_delete_guard,
    register_customer_summary_provider,
)
from apps.parties.models import Customer


class CommerceWorkspaceProvider:
    """Provides Stage 3 Home summaries and Customer/Transaction search hits."""

    def get_stage3_summary(self, business_id: UUID) -> Stage3Summary:
        today = ist_today()
        cust_qs = Customer.objects.for_business(business_id).filter(is_archived=False)
        tx_qs = (
            SaleTransaction.objects.for_business(business_id)
            .select_related("customer")
            .order_by("due_date", "-occurred_on")
        )

        customer_count = cust_qs.count()
        transaction_count = tx_qs.count()
        customers = [
            Stage3CustomerPreview(
                id=c.id,
                name=c.name,
                subtitle=c.gstin or c.pan or "Customer",
            )
            for c in cust_qs.prefetch_related("contacts")[:8]
        ]
        upcoming = [
            Stage3TransactionDue(
                id=tx.id,
                customer_name=tx.customer.name,
                reference=tx.reference_number or tx.description,
                amount_inr=Money(tx.amount).to_str(),
                due_date=tx.due_date.isoformat(),
                is_overdue=today > tx.due_date,
            )
            for tx in tx_qs[:10]
        ]
        return Stage3Summary(
            customers=customers,
            upcoming_transactions=upcoming,
            customer_count=customer_count,
            transaction_count=transaction_count,
        )

    def get_dashboard_summary(self, business_id: UUID) -> DashboardSummary | None:
        return None

    def search_for_business(self, business_id: UUID, query: str) -> list[SearchHit]:
        hits: list[SearchHit] = []
        cust_matches = (
            Customer.objects.for_business(business_id)
            .filter(
                Q(name__icontains=query)
                | Q(gstin__icontains=query)
                | Q(pan__icontains=query)
                | Q(contacts__name__icontains=query)
            )
            .distinct()[:5]
        )
        for c in cust_matches:
            subtitle = "Customer (archived)" if c.is_archived else (c.gstin or c.pan or "Customer")
            hits.append(
                SearchHit(
                    kind="customer",
                    title=c.name,
                    subtitle=subtitle,
                    path=f"/customers/{c.id}",
                )
            )

        tx_matches = (
            SaleTransaction.objects.for_business(business_id)
            .select_related("customer")
            .filter(
                Q(description__icontains=query)
                | Q(reference_number__icontains=query)
                | Q(customer__name__icontains=query)
            )
            .order_by("-occurred_on", "-id")[:5]
        )
        for tx in tx_matches:
            ref = f"{tx.reference_number} · " if tx.reference_number else ""
            hits.append(
                SearchHit(
                    kind="transaction",
                    title=f"{tx.description} (₹{Money(tx.amount).to_str()})",
                    subtitle=f"{ref}{tx.customer.name}",
                    path=f"/customers/{tx.customer_id}",
                )
            )
        return hits


class CommercePartyLedgerProvider:
    """Provides customer transaction rollups and delete protection to apps.parties."""

    def customer_has_transactions(self, business_id: UUID, customer_id: UUID) -> bool:
        return SaleTransaction.objects.filter(
            business_id=business_id, customer_id=customer_id
        ).exists()

    def get_customer_summary(
        self,
        business_id: UUID,
        customer_id: UUID,
        *,
        enterprise_type: str,
    ) -> CustomerLedgerSummary:
        today = ist_today()
        txs = list(
            SaleTransaction.objects.for_business(business_id)
            .filter(customer_id=customer_id)
            .order_by("-occurred_on", "-recorded_at", "-id")
        )
        total_money = Money.zero()
        past_due_count = 0
        rows: list[CustomerTransactionSummaryRow] = []

        for tx in txs:
            amt = Money(tx.amount)
            total_money = total_money + amt
            assess = assess_payment_terms(
                sale_date=tx.occurred_on,
                credit_days=tx.credit_days,
                written_agreement=tx.terms_written,
                enterprise_type=enterprise_type,
                today=today,
            )
            if assess.is_past_due:
                past_due_count += 1
            rows.append(
                CustomerTransactionSummaryRow(
                    id=tx.id,
                    description=tx.description,
                    reference_number=tx.reference_number,
                    amount_inr=amt.to_str(),
                    occurred_on=tx.occurred_on.isoformat(),
                    recorded_at=tx.recorded_at.isoformat(),
                    updated_at=tx.updated_at.isoformat(),
                    credit_days=tx.credit_days,
                    terms_written=tx.terms_written,
                    due_date=tx.due_date.isoformat(),
                    assessment=assess,
                )
            )

        return CustomerLedgerSummary(
            total_sold_inr=total_money.to_str(),
            transaction_count=len(rows),
            past_due_count=past_due_count,
            transactions=rows,
        )


class CommerceEvidenceTargetResolver:
    """Resolves transaction links cleanly for apps.evidence."""

    def supports_evidence_target(self, target_type: str) -> bool:
        return target_type == "transaction"

    def resolve_evidence_target(
        self, business_id: UUID, target_type: str, target_id: UUID
    ) -> EvidenceTargetInfo | None:
        tx = (
            SaleTransaction.objects.for_business(business_id)
            .filter(id=target_id)
            .only("id", "customer_id", "description", "amount")
            .first()
        )
        if tx is None:
            return None
        return EvidenceTargetInfo(
            target_type="transaction",
            target_id=tx.id,
            label=f"{tx.description} (₹{Money(tx.amount).to_str()})",
            path=f"/customers/{tx.customer_id}",
        )


_WORKSPACE_PROVIDER = CommerceWorkspaceProvider()
_LEDGER_PROVIDER = CommercePartyLedgerProvider()
_EVIDENCE_RESOLVER = CommerceEvidenceTargetResolver()


def install_commerce_providers() -> None:
    """Register Stage 3 providers idempotently with lower-layer registries."""
    register_home_provider(_WORKSPACE_PROVIDER)
    register_search_provider(_WORKSPACE_PROVIDER)
    register_customer_delete_guard(_LEDGER_PROVIDER)
    register_customer_summary_provider(_LEDGER_PROVIDER)
    register_evidence_target_resolver(_EVIDENCE_RESOLVER)
