from uuid import UUID

from django.http import HttpRequest
from ninja import Router, Status

from apps.core.context import get_actor, get_client_ip
from apps.parties.ledger import CustomerLedgerSummary
from apps.parties.models import Customer, CustomerContact
from apps.parties.schemas import (
    ContactIn,
    ContactOut,
    ContactUpdateIn,
    CustomerCreateIn,
    CustomerDetailOut,
    CustomerListItemOut,
    CustomerListOut,
    CustomerTransactionSummaryOut,
    CustomerUpdateIn,
    TermsAssessmentOut,
)
from apps.parties.services import (
    ContactInput,
    add_customer_contact,
    create_customer,
    delete_customer,
    delete_customer_contact,
    get_customer_detail_for_actor,
    list_customers_for_actor,
    set_customer_archived,
    update_customer,
    update_customer_contact,
)

router = Router(tags=["customers"])


def _to_contact_out(c: CustomerContact) -> ContactOut:
    return ContactOut(
        id=c.id,
        customer_id=c.customer_id,
        name=c.name,
        phone=c.phone,
        email=c.email,
        address=c.address,
        role=c.role,
        is_primary=c.is_primary,
        recorded_at=c.recorded_at,
        updated_at=c.updated_at,
    )


def _to_customer_list_item(c: Customer) -> CustomerListItemOut:
    contacts = list(c.contacts.all())
    primary = next((ct for ct in contacts if ct.is_primary), contacts[0] if contacts else None)
    return CustomerListItemOut(
        id=c.id,
        name=c.name,
        gstin=c.gstin,
        pan=c.pan,
        notes=c.notes,
        is_archived=c.is_archived,
        archived_at=c.archived_at,
        primary_contact=_to_contact_out(primary) if primary else None,
        contact_count=len(contacts),
        recorded_at=c.recorded_at,
        updated_at=c.updated_at,
    )


def _to_customer_detail_out(
    c: Customer,
    summary: CustomerLedgerSummary,
    *,
    can_delete: bool,
) -> CustomerDetailOut:
    contacts = [_to_contact_out(ct) for ct in c.contacts.all()]
    tx_rows = [
        CustomerTransactionSummaryOut(
            id=tx.id,
            description=tx.description,
            reference_number=tx.reference_number,
            amount_inr=tx.amount_inr,
            occurred_on=tx.occurred_on,
            recorded_at=tx.recorded_at,
            updated_at=tx.updated_at,
            credit_days=tx.credit_days,
            terms_written=tx.terms_written,
            due_date=tx.due_date,
            assessment=TermsAssessmentOut(
                credit_days=tx.assessment.credit_days,
                terms_written=tx.assessment.terms_written,
                agreed_due_date=tx.assessment.agreed_due_date.isoformat(),
                msmed_applies=tx.assessment.msmed_applies,
                legal_cap_days=tx.assessment.legal_cap_days,
                legal_limit_date=(
                    tx.assessment.legal_limit_date.isoformat()
                    if tx.assessment.legal_limit_date
                    else None
                ),
                exceeds_legal_cap=tx.assessment.exceeds_legal_cap,
                days_over_cap=tx.assessment.days_over_cap,
                is_past_due=tx.assessment.is_past_due,
                days_past_due=tx.assessment.days_past_due,
                is_past_legal_limit=tx.assessment.is_past_legal_limit,
                notice=tx.assessment.notice,
            ),
        )
        for tx in summary.transactions
    ]
    return CustomerDetailOut(
        id=c.id,
        name=c.name,
        gstin=c.gstin,
        pan=c.pan,
        notes=c.notes,
        is_archived=c.is_archived,
        archived_at=c.archived_at,
        contacts=contacts,
        total_sold_inr=summary.total_sold_inr,
        transaction_count=summary.transaction_count,
        past_due_count=summary.past_due_count,
        transactions=tx_rows,
        can_delete=can_delete,
        recorded_at=c.recorded_at,
        updated_at=c.updated_at,
    )


@router.get("", response=CustomerListOut, summary="List customers for own business")
def list_customers(
    request: HttpRequest,
    q: str = "",
    include_archived: bool = False,
) -> CustomerListOut:
    actor = get_actor(request)
    items = list_customers_for_actor(actor, query=q, include_archived=include_archived)
    return CustomerListOut(items=[_to_customer_list_item(c) for c in items], total=len(items))


@router.post("", response={201: CustomerListItemOut}, summary="Create a customer")
def create_customer_view(
    request: HttpRequest, payload: CustomerCreateIn
) -> Status[CustomerListItemOut]:
    actor = get_actor(request)
    ic = (
        ContactInput(
            name=payload.initial_contact.name,
            phone=payload.initial_contact.phone,
            email=payload.initial_contact.email,
            address=payload.initial_contact.address,
            role=payload.initial_contact.role,
            is_primary=True,
        )
        if payload.initial_contact is not None
        else None
    )
    customer = create_customer(
        actor,
        name=payload.name,
        gstin=payload.gstin,
        pan=payload.pan,
        notes=payload.notes,
        initial_contact=ic,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_customer_list_item(customer))


@router.get("/{customer_id}", response=CustomerDetailOut, summary="Get customer detail")
def get_customer_view(request: HttpRequest, customer_id: UUID) -> CustomerDetailOut:
    actor = get_actor(request)
    customer, summary, can_delete = get_customer_detail_for_actor(actor, customer_id)
    return _to_customer_detail_out(customer, summary, can_delete=can_delete)


@router.patch("/{customer_id}", response=CustomerListItemOut, summary="Update customer details")
def update_customer_view(
    request: HttpRequest, customer_id: UUID, payload: CustomerUpdateIn
) -> CustomerListItemOut:
    actor = get_actor(request)
    customer = update_customer(
        actor,
        customer_id,
        name=payload.name,
        gstin=payload.gstin,
        pan=payload.pan,
        notes=payload.notes,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_customer_list_item(customer)


@router.post("/{customer_id}/archive", response=CustomerListItemOut, summary="Archive a customer")
def archive_customer_view(request: HttpRequest, customer_id: UUID) -> CustomerListItemOut:
    actor = get_actor(request)
    customer = set_customer_archived(
        actor,
        customer_id,
        archived=True,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_customer_list_item(customer)


@router.post(
    "/{customer_id}/restore", response=CustomerListItemOut, summary="Restore an archived customer"
)
def restore_customer_view(request: HttpRequest, customer_id: UUID) -> CustomerListItemOut:
    actor = get_actor(request)
    customer = set_customer_archived(
        actor,
        customer_id,
        archived=False,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_customer_list_item(customer)


@router.delete(
    "/{customer_id}",
    response={204: None},
    summary="Delete a customer (blocked if customer has any transactions)",
)
def delete_customer_view(request: HttpRequest, customer_id: UUID) -> Status[None]:
    actor = get_actor(request)
    delete_customer(
        actor,
        customer_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(204, None)


@router.post(
    "/{customer_id}/contacts",
    response={201: ContactOut},
    summary="Add a contact point to a customer",
)
def add_contact_view(
    request: HttpRequest, customer_id: UUID, payload: ContactIn
) -> Status[ContactOut]:
    actor = get_actor(request)
    contact = add_customer_contact(
        actor,
        customer_id,
        ContactInput(
            name=payload.name,
            phone=payload.phone,
            email=payload.email,
            address=payload.address,
            role=payload.role,
            is_primary=payload.is_primary,
        ),
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(201, _to_contact_out(contact))


@router.patch(
    "/{customer_id}/contacts/{contact_id}",
    response=ContactOut,
    summary="Update a customer contact or mark it as main contact",
)
def update_contact_view(
    request: HttpRequest,
    customer_id: UUID,
    contact_id: UUID,
    payload: ContactUpdateIn,
) -> ContactOut:
    actor = get_actor(request)
    contact = update_customer_contact(
        actor,
        customer_id,
        contact_id,
        name=payload.name,
        phone=payload.phone,
        email=payload.email,
        address=payload.address,
        role=payload.role,
        is_primary=payload.is_primary,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_contact_out(contact)


@router.delete(
    "/{customer_id}/contacts/{contact_id}",
    response={204: None},
    summary="Remove a contact point from a customer",
)
def delete_contact_view(
    request: HttpRequest, customer_id: UUID, contact_id: UUID
) -> Status[None]:
    actor = get_actor(request)
    delete_customer_contact(
        actor,
        customer_id,
        contact_id,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return Status(204, None)
