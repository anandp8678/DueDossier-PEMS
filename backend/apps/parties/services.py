"""Customer and contact management services with strict tenant isolation and diary logging."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.db.models.deletion import ProtectedError
from django.utils import timezone

from apps.businesses.services import get_business_for_actor
from apps.core.audit import compute_field_diff, record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.errors import Conflict, NotFound, ValidationFailed
from apps.core.domain.identifiers import (
    normalize_optional_email,
    normalize_optional_text,
    normalize_phone,
    normalize_required_name,
    validate_gstin,
    validate_pan,
)
from apps.parties.ledger import (
    CustomerLedgerSummary,
    customer_has_transactions,
    get_customer_ledger_summary,
)
from apps.parties.models import Customer, CustomerContact

MAX_NOTES_LEN = 2000
MAX_ADDRESS_LEN = 500
MAX_ROLE_LEN = 80


@dataclass(frozen=True, slots=True)
class ContactInput:
    name: str
    phone: str = ""
    email: str = ""
    address: str = ""
    role: str = ""
    is_primary: bool = False


def _map_customer_integrity_error(exc: IntegrityError) -> Conflict:
    msg = str(exc)
    if "uq_customer_biz_gstin_nonempty" in msg:
        return Conflict(
            "A customer with this GST number already exists in your business",
            details={"fields": {"gstin": "This GST number is already used by another customer"}},
        )
    if "uq_customer_biz_pan_nonempty" in msg:
        return Conflict(
            "A customer with this PAN already exists in your business",
            details={"fields": {"pan": "This PAN is already used by another customer"}},
        )
    return Conflict("Customer conflict")


def _customer_snapshot(c: Customer) -> dict[str, str]:
    return {
        "name": c.name,
        "gstin": c.gstin,
        "pan": c.pan,
        "notes": c.notes,
    }


def _contact_snapshot(c: CustomerContact) -> dict[str, str]:
    return {
        "name": c.name,
        "phone": c.phone,
        "email": c.email,
        "address": c.address,
        "role": c.role,
        "is_primary": "true" if c.is_primary else "false",
    }


def _validate_contact_fields(data: ContactInput) -> dict[str, Any]:
    return {
        "name": normalize_required_name(data.name, field="name", label="Contact name"),
        "phone": normalize_phone(data.phone),
        "email": normalize_optional_email(data.email),
        "address": normalize_optional_text(
            data.address, max_len=MAX_ADDRESS_LEN, field="address"
        ),
        "role": normalize_optional_text(data.role, max_len=MAX_ROLE_LEN, field="role"),
        "is_primary": bool(data.is_primary),
    }


def _lock_customer(business_id: UUID, customer_id: UUID) -> Customer:
    try:
        return Customer.objects.select_for_update().get(business_id=business_id, id=customer_id)
    except Customer.DoesNotExist as exc:
        raise NotFound("Record not found") from exc


def _lock_contact(business_id: UUID, customer_id: UUID, contact_id: UUID) -> CustomerContact:
    try:
        contact = CustomerContact.objects.select_for_update().get(
            business_id=business_id, id=contact_id
        )
    except CustomerContact.DoesNotExist as exc:
        raise NotFound("Record not found") from exc
    if contact.customer_id != customer_id:
        raise ValidationFailed("Contact does not belong to the requested customer")
    return contact


def list_customers_for_actor(
    actor: ActorContext,
    *,
    query: str = "",
    include_archived: bool = False,
) -> list[Customer]:
    """List customers strictly within the actor's business."""
    qs = Customer.objects.for_business(actor.business_id).prefetch_related("contacts")
    if not include_archived:
        qs = qs.filter(is_archived=False)
    cleaned = query.strip()
    if cleaned:
        qs = qs.filter(
            Q(name__icontains=cleaned)
            | Q(gstin__icontains=cleaned)
            | Q(pan__icontains=cleaned)
            | Q(notes__icontains=cleaned)
            | Q(contacts__name__icontains=cleaned)
            | Q(contacts__phone__icontains=cleaned)
            | Q(contacts__email__icontains=cleaned)
        ).distinct()
    return list(qs.order_by("name", "id"))


def get_customer_detail_for_actor(
    actor: ActorContext,
    customer_id: UUID,
) -> tuple[Customer, CustomerLedgerSummary, bool]:
    """Fetch a single customer with contacts, ledger summary, and delete eligibility."""
    biz = get_business_for_actor(actor)
    customer = (
        Customer.objects.for_business(biz.id)
        .prefetch_related("contacts")
        .get_for_business(biz.id, customer_id)
    )
    summary = get_customer_ledger_summary(
        biz.id, customer.id, enterprise_type=biz.enterprise_type
    )
    can_delete = not customer_has_transactions(biz.id, customer.id)
    return customer, summary, can_delete


def create_customer(
    actor: ActorContext,
    *,
    name: str,
    gstin: str = "",
    pan: str = "",
    notes: str = "",
    initial_contact: ContactInput | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> Customer:
    """Create a tenant-owned Customer (and optional main contact) with diary logging."""
    clean_name = normalize_required_name(name, field="name", label="Customer name")
    clean_gstin = validate_gstin(gstin)
    clean_pan = validate_pan(pan)
    clean_notes = normalize_optional_text(notes, max_len=MAX_NOTES_LEN, field="notes")
    contact_fields = _validate_contact_fields(initial_contact) if initial_contact else None

    with transaction.atomic():
        biz = get_business_for_actor(actor)
        try:
            with transaction.atomic():
                customer = Customer.objects.create(
                    business=biz,
                    name=clean_name,
                    gstin=clean_gstin,
                    pan=clean_pan,
                    notes=clean_notes,
                )
        except IntegrityError as exc:
            raise _map_customer_integrity_error(exc) from exc

        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="customer.created",
            target_type="customer",
            target_id=customer.id,
            summary=f"Added customer {customer.name}",
            changes={
                "name": {"before": "", "after": customer.name},
                **({"gstin": {"before": "", "after": customer.gstin}} if customer.gstin else {}),
                **({"pan": {"before": "", "after": customer.pan}} if customer.pan else {}),
            },
            request_id=request_id,
            ip_address=ip_address,
        )

        if contact_fields is not None:
            contact = CustomerContact.objects.create(
                business=biz,
                customer=customer,
                name=contact_fields["name"],
                phone=contact_fields["phone"],
                email=contact_fields["email"],
                address=contact_fields["address"],
                role=contact_fields["role"],
                is_primary=True,
            )
            record_audit_event(
                business_id=biz.id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action="customer_contact.created",
                target_type="customer_contact",
                target_id=contact.id,
                summary=f"Added main contact {contact.name} for {customer.name}",
                changes={"name": {"before": "", "after": contact.name}},
                request_id=request_id,
                ip_address=ip_address,
            )

        return (
            Customer.objects.for_business(biz.id)
            .prefetch_related("contacts")
            .get_for_business(biz.id, customer.id)
        )


def update_customer(
    actor: ActorContext,
    customer_id: UUID,
    *,
    name: str | None = None,
    gstin: str | None = None,
    pan: str | None = None,
    notes: str | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> Customer:
    """Update customer profile fields and record exact diffs in the immutable diary."""
    with transaction.atomic():
        customer = _lock_customer(actor.business_id, customer_id)
        before = _customer_snapshot(customer)

        if name is not None:
            customer.name = normalize_required_name(name, field="name", label="Customer name")
        if gstin is not None:
            customer.gstin = validate_gstin(gstin)
        if pan is not None:
            customer.pan = validate_pan(pan)
        if notes is not None:
            customer.notes = normalize_optional_text(notes, max_len=MAX_NOTES_LEN, field="notes")

        after = _customer_snapshot(customer)
        diff = compute_field_diff(before, after)
        if not diff:
            return (
                Customer.objects.for_business(actor.business_id)
                .prefetch_related("contacts")
                .get_for_business(actor.business_id, customer.id)
            )

        try:
            with transaction.atomic():
                customer.save(update_fields=["name", "gstin", "pan", "notes", "updated_at"])
        except IntegrityError as exc:
            raise _map_customer_integrity_error(exc) from exc

        changed = ", ".join(sorted(diff.keys()))
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="customer.updated",
            target_type="customer",
            target_id=customer.id,
            summary=f"Updated customer {customer.name} ({changed})",
            changes=diff,
            request_id=request_id,
            ip_address=ip_address,
        )
        return (
            Customer.objects.for_business(actor.business_id)
            .prefetch_related("contacts")
            .get_for_business(actor.business_id, customer.id)
        )


def set_customer_archived(
    actor: ActorContext,
    customer_id: UUID,
    *,
    archived: bool,
    request_id: str = "",
    ip_address: str | None = None,
) -> Customer:
    """Archive or restore a customer (safe alternative to deleting customers with sales)."""
    with transaction.atomic():
        customer = _lock_customer(actor.business_id, customer_id)
        if customer.is_archived != archived:
            customer.is_archived = archived
            customer.archived_at = timezone.now() if archived else None
            customer.save(update_fields=["is_archived", "archived_at", "updated_at"])
            record_audit_event(
                business_id=actor.business_id,
                actor_user_id=actor.user_id,
                actor_email=actor.actor_email,
                action="customer.archived" if archived else "customer.restored",
                target_type="customer",
                target_id=customer.id,
                summary=f"{'Archived' if archived else 'Restored'} customer {customer.name}",
                changes={
                    "is_archived": {
                        "before": "false" if archived else "true",
                        "after": "true" if archived else "false",
                    }
                },
                request_id=request_id,
                ip_address=ip_address,
            )
        return (
            Customer.objects.for_business(actor.business_id)
            .prefetch_related("contacts")
            .get_for_business(actor.business_id, customer.id)
        )


def delete_customer(
    actor: ActorContext,
    customer_id: UUID,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> None:
    """Delete a customer only if they have zero transactions; otherwise raise Conflict."""
    with transaction.atomic():
        customer = _lock_customer(actor.business_id, customer_id)
        if customer_has_transactions(actor.business_id, customer.id):
            raise Conflict(
                "This customer has transactions and cannot be deleted. Archive them instead."
            )
        deleted_name = customer.name
        deleted_id = customer.id
        try:
            with transaction.atomic():
                customer.delete()
        except ProtectedError as exc:
            raise Conflict(
                "This customer has transactions and cannot be deleted. Archive them instead."
            ) from exc

        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="customer.deleted",
            target_type="customer",
            target_id=deleted_id,
            summary=f"Deleted customer {deleted_name}",
            changes={"name": {"before": deleted_name, "after": ""}},
            request_id=request_id,
            ip_address=ip_address,
        )


def _clear_primary_contacts(customer: Customer, *, exclude_id: UUID | None = None) -> None:
    qs = CustomerContact.objects.filter(
        business_id=customer.business_id, customer=customer, is_primary=True
    )
    if exclude_id is not None:
        qs = qs.exclude(id=exclude_id)
    qs.update(is_primary=False)


def add_customer_contact(
    actor: ActorContext,
    customer_id: UUID,
    data: ContactInput,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> CustomerContact:
    """Add a contact point to a tenant-owned customer."""
    fields = _validate_contact_fields(data)
    with transaction.atomic():
        customer = _lock_customer(actor.business_id, customer_id)
        has_existing_primary = CustomerContact.objects.filter(
            business_id=actor.business_id, customer=customer, is_primary=True
        ).exists()
        should_be_primary = bool(fields["is_primary"]) or not has_existing_primary
        if should_be_primary and has_existing_primary:
            _clear_primary_contacts(customer)

        contact = CustomerContact.objects.create(
            business_id=customer.business_id,
            customer=customer,
            name=fields["name"],
            phone=fields["phone"],
            email=fields["email"],
            address=fields["address"],
            role=fields["role"],
            is_primary=should_be_primary,
        )
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="customer_contact.created",
            target_type="customer_contact",
            target_id=contact.id,
            summary=f"Added contact {contact.name} to {customer.name}",
            changes={
                "name": {"before": "", "after": contact.name},
                **(
                    {"is_primary": {"before": "false", "after": "true"}}
                    if contact.is_primary
                    else {}
                ),
            },
            request_id=request_id,
            ip_address=ip_address,
        )
        return contact


def update_customer_contact(
    actor: ActorContext,
    customer_id: UUID,
    contact_id: UUID,
    *,
    name: str | None = None,
    phone: str | None = None,
    email: str | None = None,
    address: str | None = None,
    role: str | None = None,
    is_primary: bool | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> CustomerContact:
    """Edit an existing customer contact and optionally promote it to main contact."""
    with transaction.atomic():
        customer = _lock_customer(actor.business_id, customer_id)
        contact = _lock_contact(actor.business_id, customer.id, contact_id)

        before = _contact_snapshot(contact)
        if name is not None:
            contact.name = normalize_required_name(name, field="name", label="Contact name")
        if phone is not None:
            contact.phone = normalize_phone(phone)
        if email is not None:
            contact.email = normalize_optional_email(email)
        if address is not None:
            contact.address = normalize_optional_text(
                address, max_len=MAX_ADDRESS_LEN, field="address"
            )
        if role is not None:
            contact.role = normalize_optional_text(role, max_len=MAX_ROLE_LEN, field="role")
        if is_primary is not None:
            if is_primary:
                _clear_primary_contacts(customer, exclude_id=contact.id)
            contact.is_primary = is_primary

        after = _contact_snapshot(contact)
        diff = compute_field_diff(before, after)
        if not diff:
            return contact

        contact.save(
            update_fields=["name", "phone", "email", "address", "role", "is_primary", "updated_at"]
        )
        changed = ", ".join(sorted(diff.keys()))
        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="customer_contact.updated",
            target_type="customer_contact",
            target_id=contact.id,
            summary=f"Updated contact {contact.name} on {customer.name} ({changed})",
            changes=diff,
            request_id=request_id,
            ip_address=ip_address,
        )
        return contact


def delete_customer_contact(
    actor: ActorContext,
    customer_id: UUID,
    contact_id: UUID,
    *,
    request_id: str = "",
    ip_address: str | None = None,
) -> None:
    """Remove a contact point from a customer and log it in the diary."""
    with transaction.atomic():
        customer = _lock_customer(actor.business_id, customer_id)
        contact = _lock_contact(actor.business_id, customer.id, contact_id)

        contact_name = contact.name
        deleted_id = contact.id
        contact.delete()

        record_audit_event(
            business_id=actor.business_id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="customer_contact.deleted",
            target_type="customer_contact",
            target_id=deleted_id,
            summary=f"Removed contact {contact_name} from {customer.name}",
            changes={"name": {"before": contact_name, "after": ""}},
            request_id=request_id,
            ip_address=ip_address,
        )
