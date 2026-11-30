"""Business lifecycle and profile management services."""

from __future__ import annotations

from django.db import IntegrityError, transaction

from apps.businesses.models import Business, EnterpriseType
from apps.core.audit import compute_field_diff, record_audit_event
from apps.core.context import ActorContext
from apps.core.domain.errors import Conflict, NotFound, ValidationFailed
from apps.core.domain.identifiers import (
    normalize_business_name,
    validate_gstin,
    validate_udyam,
)


def validate_enterprise_type(value: str) -> EnterpriseType:
    cleaned = value.strip().lower()
    if cleaned not in (EnterpriseType.MICRO, EnterpriseType.SMALL):
        msg = "Enterprise type must be 'micro' or 'small'"
        raise ValidationFailed(msg, details={"fields": {"enterprise_type": msg}})
    return EnterpriseType(cleaned)


def _map_business_integrity_error(exc: IntegrityError) -> Conflict:
    msg = str(exc)
    if "uq_business_gstin_nonempty" in msg:
        return Conflict(
            "A business with this GST number is already registered",
            details={"fields": {"gstin": "This GST number is already registered"}},
        )
    if "uq_business_udyam_nonempty" in msg:
        return Conflict(
            "A business with this Udyam number is already registered",
            details={"fields": {"udyam_number": "This Udyam number is already registered"}},
        )
    return Conflict("Business registration conflict")


def _business_snapshot(biz: Business) -> dict[str, str]:
    return {
        "name": biz.name,
        "enterprise_type": biz.enterprise_type,
        "gstin": biz.gstin,
        "udyam_number": biz.udyam_number,
    }


def create_business(
    *,
    name: str,
    enterprise_type: str,
    gstin: str = "",
    udyam_number: str = "",
    name_field: str = "name",
) -> Business:
    """Validate and create a Business row. Caller is expected to wrap in a transaction."""
    clean_name = normalize_business_name(name, field=name_field)
    clean_type = validate_enterprise_type(enterprise_type)
    clean_gstin = validate_gstin(gstin)
    clean_udyam = validate_udyam(udyam_number)

    try:
        with transaction.atomic():
            return Business.objects.create(
                name=clean_name,
                enterprise_type=clean_type,
                gstin=clean_gstin,
                udyam_number=clean_udyam,
            )
    except IntegrityError as exc:
        raise _map_business_integrity_error(exc) from exc


def get_business_for_actor(actor: ActorContext) -> Business:
    """Fetch only the business associated with the authenticated actor's session."""
    try:
        return Business.objects.get(id=actor.business_id, is_active=True)
    except Business.DoesNotExist as exc:
        raise NotFound("Business not found") from exc


def update_business_profile(
    actor: ActorContext,
    *,
    name: str | None = None,
    enterprise_type: str | None = None,
    gstin: str | None = None,
    udyam_number: str | None = None,
    request_id: str = "",
    ip_address: str | None = None,
) -> Business:
    """Update the actor's own business profile and record field diffs in the immutable diary."""
    with transaction.atomic():
        try:
            biz = Business.objects.select_for_update().get(id=actor.business_id, is_active=True)
        except Business.DoesNotExist as exc:
            raise NotFound("Business not found") from exc

        before = _business_snapshot(biz)

        if name is not None:
            biz.name = normalize_business_name(name, field="name")
        if enterprise_type is not None:
            biz.enterprise_type = validate_enterprise_type(enterprise_type)
        if gstin is not None:
            biz.gstin = validate_gstin(gstin)
        if udyam_number is not None:
            biz.udyam_number = validate_udyam(udyam_number)

        after = _business_snapshot(biz)
        diff = compute_field_diff(before, after)
        if not diff:
            return biz

        try:
            with transaction.atomic():
                biz.save(
                    update_fields=[
                        "name",
                        "enterprise_type",
                        "gstin",
                        "udyam_number",
                        "updated_at",
                    ]
                )
        except IntegrityError as exc:
            raise _map_business_integrity_error(exc) from exc

        changed_fields = ", ".join(sorted(diff.keys()))
        record_audit_event(
            business_id=biz.id,
            actor_user_id=actor.user_id,
            actor_email=actor.actor_email,
            action="business.updated",
            target_type="business",
            target_id=biz.id,
            summary=f"Updated business profile ({changed_fields})",
            changes=diff,
            request_id=request_id,
            ip_address=ip_address,
        )
        return biz
