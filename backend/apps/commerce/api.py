from datetime import date
from uuid import UUID

from django.http import HttpRequest
from ninja import Router, Status

from apps.businesses.models import Business
from apps.businesses.schemas import AuditEventOut
from apps.commerce.models import SaleTransaction
from apps.commerce.schemas import (
    TransactionCorrectIn,
    TransactionCreateIn,
    TransactionHistoryOut,
    TransactionListOut,
    TransactionOut,
)
from apps.commerce.services import (
    assess_transaction_terms,
    correct_transaction,
    create_transaction,
    get_transaction_detail_for_actor,
    list_transaction_history_for_actor,
    list_transactions_for_actor,
)
from apps.core.context import get_actor, get_client_ip
from apps.core.domain.dates import ist_today
from apps.core.domain.money import Money
from apps.parties.schemas import TermsAssessmentOut

router = Router(tags=["transactions"])


def _to_transaction_out(
    tx: SaleTransaction,
    biz: Business,
    *,
    today: date | None = None,
) -> TransactionOut:
    assess = assess_transaction_terms(tx, enterprise_type=biz.enterprise_type, today=today)
    return TransactionOut(
        id=tx.id,
        customer_id=tx.customer_id,
        customer_name=tx.customer.name,
        customer_archived=tx.customer.is_archived,
        description=tx.description,
        reference_number=tx.reference_number,
        amount_inr=Money(tx.amount).to_str(),
        occurred_on=tx.occurred_on,
        recorded_at=tx.recorded_at,
        updated_at=tx.updated_at,
        credit_days=tx.credit_days,
        terms_written=tx.terms_written,
        due_date=tx.due_date,
        assessment=TermsAssessmentOut(
            credit_days=assess.credit_days,
            terms_written=assess.terms_written,
            agreed_due_date=assess.agreed_due_date.isoformat(),
            msmed_applies=assess.msmed_applies,
            legal_cap_days=assess.legal_cap_days,
            legal_limit_date=(
                assess.legal_limit_date.isoformat() if assess.legal_limit_date else None
            ),
            exceeds_legal_cap=assess.exceeds_legal_cap,
            days_over_cap=assess.days_over_cap,
            is_past_due=assess.is_past_due,
            days_past_due=assess.days_past_due,
            is_past_legal_limit=assess.is_past_legal_limit,
            notice=assess.notice,
        ),
    )


@router.get("", response=TransactionListOut, summary="List sale transactions for own business")
def list_transactions_view(
    request: HttpRequest,
    customer_id: UUID | None = None,
    overdue_only: bool = False,
    q: str = "",
) -> TransactionListOut:
    actor = get_actor(request)
    items, biz, total_money, past_due = list_transactions_for_actor(
        actor,
        customer_id=customer_id,
        overdue_only=overdue_only,
        query=q,
    )
    today = ist_today()
    return TransactionListOut(
        items=[_to_transaction_out(tx, biz, today=today) for tx in items],
        total=len(items),
        total_amount_inr=total_money.to_str(),
        past_due_count=past_due,
    )


@router.post("", response={201: TransactionOut}, summary="Record a new sale transaction")
def create_transaction_view(
    request: HttpRequest, payload: TransactionCreateIn
) -> Status[TransactionOut]:
    actor = get_actor(request)
    tx, biz = create_transaction(
        actor,
        customer_id=payload.customer_id,
        description=payload.description,
        reference_number=payload.reference_number,
        amount=payload.amount,
        occurred_on=payload.occurred_on,
        credit_days=payload.credit_days,
        terms_written=payload.terms_written,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_transaction_out(tx, biz))


@router.get("/{tx_id}", response=TransactionOut, summary="Get single transaction detail")
def get_transaction_view(request: HttpRequest, tx_id: UUID) -> TransactionOut:
    actor = get_actor(request)
    tx, biz = get_transaction_detail_for_actor(actor, tx_id)
    return _to_transaction_out(tx, biz)


@router.patch(
    "/{tx_id}",
    response=TransactionOut,
    summary="Correct a transaction with visible audit trail logging",
)
def correct_transaction_view(
    request: HttpRequest, tx_id: UUID, payload: TransactionCorrectIn
) -> TransactionOut:
    actor = get_actor(request)
    tx, biz = correct_transaction(
        actor,
        tx_id,
        description=payload.description,
        reference_number=payload.reference_number,
        amount=payload.amount,
        occurred_on=payload.occurred_on,
        credit_days=payload.credit_days,
        terms_written=payload.terms_written,
        correction_reason=payload.correction_reason,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_transaction_out(tx, biz)


@router.get(
    "/{tx_id}/history",
    response=TransactionHistoryOut,
    summary="List creation and correction diary entries for a transaction",
)
def get_transaction_history_view(request: HttpRequest, tx_id: UUID) -> TransactionHistoryOut:
    actor = get_actor(request)
    events = list_transaction_history_for_actor(actor, tx_id)
    return TransactionHistoryOut(
        items=[
            AuditEventOut(
                id=e.id,
                action=e.action,
                target_type=e.target_type,
                target_id=e.target_id,
                actor_email=e.actor_email,
                summary=e.summary,
                changes=e.changes,
                request_id=e.request_id,
                recorded_at=e.recorded_at,
            )
            for e in events
        ],
        total=len(events),
    )
