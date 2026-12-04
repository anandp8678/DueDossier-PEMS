from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import DatabaseError, connection
from django.test import Client
from ninja.testing import TestClient

from apps.accounts.auth import SessionAuth
from apps.businesses.workspace import InvoiceContextInfo
from apps.communications.models import CommunicationAmendment, CommunicationEntry
from apps.core.context import ActorContext
from apps.core.domain.errors import PermissionDenied
from apps.core.domain.evidence import RECORDING_CONSENT_NOTICE
from apps.core.models import AuditEvent
from config.api import api

VALID_PW = "FollowUpVault#2026"


def _signup(email: str, business_name: str) -> tuple[Client, str]:
    client = Client()
    resp = client.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": email,
                "password": VALID_PW,
                "business_name": business_name,
                "enterprise_type": "micro",
            }
        ),
        content_type="application/json",
    )
    assert resp.status_code == 201
    return client, resp.json()["business"]["id"]


def test_communication_models_block_overwrite_and_delete():
    entry = CommunicationEntry(
        id=uuid4(),
        business_id=uuid4(),
        customer_id=uuid4(),
        channel="phone_call",
        direction="outbound",
        outcome="promised_to_pay",
        occurred_at=datetime(2026, 12, 4, 7, 0, tzinfo=UTC),
        summary="Promised payment next Friday",
    )
    entry._state.adding = False
    with pytest.raises(PermissionDenied, match="amendment"):
        entry.save()
    with pytest.raises(PermissionDenied):
        entry.delete()

    amend = CommunicationAmendment(
        id=uuid4(),
        business_id=entry.business_id,
        entry=entry,
        reason="Clarified invoice number",
        corrected_summary="Promised payment for INV-014 next Friday",
    )
    amend._state.adding = False
    with pytest.raises(PermissionDenied):
        amend.save()
    with pytest.raises(PermissionDenied):
        amend.delete()


def test_communications_message_drafts_and_future_guard_without_db():
    inv_id = uuid4()
    cust_id = uuid4()
    actor = ActorContext(
        user_id=uuid4(),
        business_id=uuid4(),
        actor_email="owner@kaveri.in",
        role="owner",
    )
    fake_inv = InvoiceContextInfo(
        id=inv_id,
        customer_id=cust_id,
        customer_name="Sharma Traders",
        invoice_number="INV-014",
        invoice_date=date(2026, 11, 20),
        due_date=date(2026, 12, 1),
        total_inr="11800.00",
        balance_inr="11800.00",
        days_late=3,
    )
    fake_biz = SimpleNamespace(id=actor.business_id, name="Kaveri Components")

    tc = TestClient(api)
    with (
        patch.object(SessionAuth, "__call__", return_value=actor),
        patch("apps.communications.services.resolve_invoice_context", return_value=fake_inv),
        patch("apps.communications.services.get_business_for_actor", return_value=fake_biz),
        patch("apps.communications.services.ist_today", return_value=date(2026, 12, 4)),
    ):
        resp = tc.get(f"/communications/message-templates?invoice_id={inv_id}")
        assert resp.status_code == 200
        body = resp.json()
        assert body["invoice_number"] == "INV-014"
        assert len(body["drafts"]) == 3
        formal = next(d for d in body["drafts"] if d["key"] == "formal_notice_summary")
        assert "Sharma Traders" in formal["body"]
        assert "₹11,800.00" in formal["body"]
        assert "3 days" in formal["body"]

    with (
        patch.object(SessionAuth, "__call__", return_value=actor),
        patch(
            "apps.communications.services.Customer.objects.get_for_business",
            return_value=SimpleNamespace(id=cust_id, name="Sharma Traders"),
        ),
    ):
        future_iso = (datetime.now(UTC) + timedelta(days=1)).isoformat()
        bad = tc.post(
            "/communications",
            json={
                "customer_id": str(cust_id),
                "channel": "phone_call",
                "direction": "outbound",
                "outcome": "no_answer",
                "occurred_at": future_iso,
                "summary": "Planned future call",
            },
        )
        assert bad.status_code == 422
        assert "occurred_at" in bad.json()["error"]["details"]["fields"]


@pytest.mark.integration
@pytest.mark.django_db
def test_communications_lifecycle_isolation_amendments_ist_reminders_and_privacy(
    tmp_path, settings
):
    settings.PRIVATE_STORAGE_ROOT = tmp_path

    client_a, _ = _signup("comm-a@kaveri.in", "Kaveri Components")
    client_b, _ = _signup("comm-b@other.in", "Other Traders")

    cust_resp = client_a.post(
        "/api/customers",
        data=json.dumps(
            {
                "name": "Sharma Traders",
                "initial_contact": {
                    "name": "Rajesh Sharma",
                    "phone": "+91 98200 11111",
                    "role": "Accounts manager",
                    "is_primary": True,
                },
            }
        ),
        content_type="application/json",
    )
    assert cust_resp.status_code == 201
    customer_id = cust_resp.json()["id"]
    contact_id = cust_resp.json()["primary_contact"]["id"]

    tx_resp = client_a.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": customer_id,
                "description": "Pump assembly",
                "amount": "5000.00",
                "occurred_on": "2026-11-20",
                "credit_days": 10,
                "terms_written": True,
            }
        ),
        content_type="application/json",
    )
    tx_id = tx_resp.json()["id"]
    inv_resp = client_a.post(
        "/api/invoices",
        data=json.dumps(
            {
                "transaction_id": tx_id,
                "invoice_number": "INV-014",
                "invoice_date": "2026-11-20",
                "lines": [
                    {
                        "description": "Pump assembly",
                        "quantity": "1",
                        "rate": "5000.00",
                        "tax_rate": "0.00",
                    }
                ],
            }
        ),
        content_type="application/json",
    )
    invoice_id = inv_resp.json()["id"]

    # Upload audio evidence and confirm consent notice flag surfaces.
    mp3 = SimpleUploadedFile(
        "call.mp3", b"ID3\x03\x00\x00\x00call-audio", content_type="audio/mpeg"
    )
    ev_resp = client_a.post(
        "/api/evidence",
        data={"file": mp3, "title": "Call recording 1", "evidence_type": "other"},
    )
    assert ev_resp.status_code == 201
    assert ev_resp.json()["is_audio"] is True
    assert ev_resp.json()["consent_notice"] == RECORDING_CONSENT_NOTICE
    ev_id = ev_resp.json()["id"]

    # Future occurred_at is rejected cleanly.
    bad_future = client_a.post(
        "/api/communications",
        data=json.dumps(
            {
                "customer_id": customer_id,
                "channel": "phone_call",
                "direction": "outbound",
                "outcome": "no_answer",
                "occurred_at": (datetime.now(UTC) + timedelta(hours=2)).isoformat(),
                "summary": "Future attempt",
            }
        ),
        content_type="application/json",
    )
    assert bad_future.status_code == 422

    # Valid log linked to contact, invoice, and audio evidence.
    past_iso = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    created = client_a.post(
        "/api/communications",
        data=json.dumps(
            {
                "customer_id": customer_id,
                "contact_id": contact_id,
                "channel": "phone_call",
                "direction": "outbound",
                "outcome": "promised_to_pay",
                "occurred_at": past_iso,
                "summary": "Accounts manager said payment will release after 15th.",
                "invoice_ids": [invoice_id],
                "evidence_ids": [ev_id],
            }
        ),
        content_type="application/json",
    )
    assert created.status_code == 201
    entry_id = created.json()["id"]
    assert created.json()["has_audio_recording"] is True
    assert created.json()["recording_consent_notice"] == RECORDING_CONSENT_NOTICE

    # Cross-tenant isolation: Business B cannot see, view, amend, or draft for Business A.
    assert client_b.get(f"/api/communications/{entry_id}").status_code == 404
    assert (
        client_b.get(f"/api/communications/message-templates?invoice_id={invoice_id}").status_code
        == 404
    )
    assert (
        client_b.post(
            f"/api/communications/{entry_id}/amend",
            data=json.dumps({"reason": "hack", "summary": "changed"}),
            content_type="application/json",
        ).status_code
        == 404
    )

    # Visible amendment preserves original text + creates diary record.
    amended = client_a.post(
        f"/api/communications/{entry_id}/amend",
        data=json.dumps(
            {
                "reason": "Buyer clarified exact date",
                "summary": "Accounts manager promised payment on 18th.",
            }
        ),
        content_type="application/json",
    )
    assert amended.status_code == 201
    assert amended.json()["summary"] == "Accounts manager said payment will release after 15th."
    assert amended.json()["effective_summary"] == "Accounts manager promised payment on 18th."
    assert len(amended.json()["amendments"]) == 1

    # Viewing communication log writes personal-data audit event.
    view_resp = client_a.get(f"/api/communications/{entry_id}")
    assert view_resp.status_code == 200
    assert AuditEvent.objects.filter(action="communication.viewed", target_id=entry_id).exists()

    # PostgreSQL append-only trigger prevents direct SQL edits/deletes.
    with pytest.raises(DatabaseError), connection.cursor() as cur:
        cur.execute("DELETE FROM communications_communicationentry")

    # IST reminder bucket classification across overdue, today, tomorrow.
    with patch(
        "apps.communications.services.ist_today",
        return_value=date(2026, 12, 4),
    ):
        for due_str, note in [
            ("2026-12-03", "Overdue follow-up"),
            ("2026-12-04", "Call Sharma Traders today"),
            ("2026-12-05", "Check tomorrow"),
        ]:
            r = client_a.post(
                "/api/communications/reminders",
                data=json.dumps(
                    {
                        "customer_id": customer_id,
                        "invoice_id": invoice_id,
                        "due_date": due_str,
                        "note": note,
                    }
                ),
                content_type="application/json",
            )
            assert r.status_code == 201

        listed = client_a.get("/api/communications/reminders?status=open").json()
        assert listed["overdue_count"] == 1
        assert listed["due_today_count"] == 1
        assert listed["due_tomorrow_count"] == 1
        by_note = {item["note"]: item["bucket"] for item in listed["items"]}
        assert by_note == {
            "Overdue follow-up": "overdue",
            "Call Sharma Traders today": "due_today",
            "Check tomorrow": "due_tomorrow",
        }
