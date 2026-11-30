from django.http import HttpRequest
from ninja import Router

from apps.businesses.models import Business
from apps.businesses.schemas import AuditEventOut, AuditListOut, BusinessOut, BusinessUpdateIn
from apps.businesses.services import get_business_for_actor, update_business_profile
from apps.core.audit import list_audit_events_for_business
from apps.core.context import get_actor, get_client_ip
from apps.core.models import AuditEvent

router = Router(tags=["business"])


def _to_business_out(biz: Business) -> BusinessOut:
    return BusinessOut(
        id=biz.id,
        name=biz.name,
        enterprise_type=biz.enterprise_type,
        gstin=biz.gstin,
        udyam_number=biz.udyam_number,
        recorded_at=biz.recorded_at,
        updated_at=biz.updated_at,
    )


def _to_audit_out(event: AuditEvent) -> AuditEventOut:
    return AuditEventOut(
        id=event.id,
        action=event.action,
        target_type=event.target_type,
        target_id=event.target_id,
        actor_email=event.actor_email,
        summary=event.summary,
        changes=event.changes,
        request_id=event.request_id,
        recorded_at=event.recorded_at,
    )


@router.get("", response=BusinessOut, summary="Get the signed-in owner's business profile")
def get_business(request: HttpRequest) -> BusinessOut:
    actor = get_actor(request)
    return _to_business_out(get_business_for_actor(actor))


@router.patch("", response=BusinessOut, summary="Update the signed-in owner's business profile")
def patch_business(request: HttpRequest, payload: BusinessUpdateIn) -> BusinessOut:
    actor = get_actor(request)
    biz = update_business_profile(
        actor,
        name=payload.name,
        enterprise_type=payload.enterprise_type,
        gstin=payload.gstin,
        udyam_number=payload.udyam_number,
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    return _to_business_out(biz)


@router.get(
    "/audit", response=AuditListOut, summary="List immutable diary entries for own business"
)
def list_business_audit(
    request: HttpRequest,
    limit: int = 50,
    offset: int = 0,
) -> AuditListOut:
    actor = get_actor(request)
    events, total = list_audit_events_for_business(
        actor.business_id, limit=limit, offset=offset
    )
    return AuditListOut(
        items=[_to_audit_out(e) for e in events],
        total=total,
    )
