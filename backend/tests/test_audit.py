import uuid

import pytest
from django.db import DatabaseError, connection

from apps.core.audit import (
    compute_field_diff,
    list_audit_events_for_business,
    record_audit_event,
)
from apps.core.models import AuditEvent, ImmutableAuditError

pytestmark = pytest.mark.integration


def test_compute_field_diff():
    diff = compute_field_diff(
        {"name": "Alpha", "gstin": "", "enterprise_type": "micro"},
        {"name": "Alpha Traders", "gstin": "", "enterprise_type": "small"},
    )
    assert diff == {
        "name": {"before": "Alpha", "after": "Alpha Traders"},
        "enterprise_type": {"before": "micro", "after": "small"},
    }


@pytest.mark.django_db
def test_audit_diary_scoped_to_business():
    biz_a = uuid.uuid4()
    biz_b = uuid.uuid4()

    e1 = record_audit_event(
        business_id=biz_a,
        actor_user_id=uuid.uuid4(),
        actor_email="a@example.com",
        action="business.created",
        target_type="business",
        target_id=biz_a,
        summary="Created Business A",
    )
    record_audit_event(
        business_id=biz_b,
        actor_user_id=uuid.uuid4(),
        actor_email="b@example.com",
        action="business.created",
        target_type="business",
        target_id=biz_b,
        summary="Created Business B",
    )
    record_audit_event(
        business_id=None,
        actor_email="unknown@example.com",
        action="auth.login_failed",
        target_type="auth",
        summary="Failed login for unknown email",
    )

    events_a, total_a = list_audit_events_for_business(biz_a)
    assert total_a == 1
    assert [e.id for e in events_a] == [e1.id]
    assert events_a[0].actor_email == "a@example.com"


@pytest.mark.django_db
def test_audit_diary_is_immutable_in_orm_and_postgres():
    biz = uuid.uuid4()
    event = record_audit_event(
        business_id=biz,
        actor_user_id=uuid.uuid4(),
        actor_email="owner@example.com",
        action="business.updated",
        target_type="business",
        target_id=biz,
        summary="Updated business profile",
        changes={"name": {"before": "Old", "after": "New"}},
    )

    event.summary = "Tampered"
    with pytest.raises(ImmutableAuditError):
        event.save()

    with pytest.raises(ImmutableAuditError):
        event.delete()

    with pytest.raises(ImmutableAuditError):
        AuditEvent.objects.filter(id=event.id).update(summary="Tampered")

    with pytest.raises(ImmutableAuditError):
        AuditEvent.objects.filter(id=event.id).delete()

    with connection.cursor() as cur:
        with pytest.raises(DatabaseError):
            cur.execute("UPDATE core_auditevent SET summary = 'Tampered' WHERE id = %s", [event.id])
        with pytest.raises(DatabaseError):
            cur.execute("DELETE FROM core_auditevent WHERE id = %s", [event.id])
