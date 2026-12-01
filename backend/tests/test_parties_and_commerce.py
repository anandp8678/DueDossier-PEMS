import json
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from django.db.models.deletion import ProtectedError
from django.test import Client

from apps.businesses.models import Business
from apps.commerce import api as commerce_api
from apps.commerce import services as commerce_services
from apps.commerce.models import SaleTransaction
from apps.core.domain.errors import ValidationFailed
from apps.parties.models import Customer, CustomerContact

VALID_PW = "Stage3Verify#2026"


def _signup(email: str, business_name: str, enterprise_type: str = "micro") -> tuple[Client, str]:
    c = Client()
    r = c.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": email,
                "password": VALID_PW,
                "business_name": business_name,
                "enterprise_type": enterprise_type,
            }
        ),
        content_type="application/json",
    )
    assert r.status_code == 201
    return c, r.json()["business"]["id"]


def test_parse_positive_money_rejects_zero_negative_and_float():
    assert commerce_services.parse_positive_money("1250.5").amount == Decimal("1250.50")
    for bad in ("0.00", "-10.00", "1.234", "abc", 100.5):
        with pytest.raises(ValidationFailed) as exc:
            commerce_services.parse_positive_money(bad)  # type: ignore[arg-type]
        assert "amount" in exc.value.details["fields"]


def test_to_transaction_out_computes_written_and_verbal_limits():
    now = datetime.now(UTC)
    biz = Business(id=uuid4(), name="Kaveri", enterprise_type="micro")
    cust = Customer(id=uuid4(), business=biz, name="Narmada", is_archived=False)
    tx_over_verbal = SaleTransaction(
        id=uuid4(),
        business=biz,
        customer=cust,
        description="Brass valves",
        reference_number="CH-12",
        amount=Decimal("4500.00"),
        occurred_on=date(2026, 11, 1),
        credit_days=30,
        terms_written=False,
        due_date=date(2026, 12, 1),
        recorded_at=now,
        updated_at=now,
    )
    out = commerce_api._to_transaction_out(tx_over_verbal, biz, today=date(2026, 11, 20))
    assert out.amount_inr == "4500.00"
    assert out.assessment.legal_cap_days == 15
    assert out.assessment.legal_limit_date == "2026-11-16"
    assert out.assessment.exceeds_legal_cap is True
    assert out.assessment.is_past_due is False
    assert out.assessment.is_past_legal_limit is True
    assert "not legal advice" in out.assessment.notice.lower()


@pytest.mark.integration
@pytest.mark.django_db
def test_customer_contacts_primary_switching_and_delete_protection():
    client, _ = _signup("stage3@kaveri.in", "Kaveri Components", "micro")

    created = client.post(
        "/api/customers",
        data=json.dumps(
            {
                "name": "Narmada Distributors",
                "gstin": "27AAPFU0939F1ZV",
                "pan": "AAPFU0939F",
                "notes": "Key West zone buyer",
                "initial_contact": {
                    "name": "Ramesh Kulkarni",
                    "phone": "+91 98200 11111",
                    "email": "ramesh@narmada.in",
                    "address": "MIDC Bhosari, Pune",
                    "role": "Owner",
                },
            }
        ),
        content_type="application/json",
    )
    assert created.status_code == 201
    cust_id = created.json()["id"]
    assert created.json()["primary_contact"]["is_primary"] is True

    # Adding second contact and promoting it switches main contact cleanly
    second = client.post(
        f"/api/customers/{cust_id}/contacts",
        data=json.dumps(
            {
                "name": "Meera Joshi",
                "phone": "+91 98200 22222",
                "email": "accounts@narmada.in",
                "role": "Accounts person",
                "is_primary": True,
            }
        ),
        content_type="application/json",
    )
    assert second.status_code == 201
    detail = client.get(f"/api/customers/{cust_id}").json()
    primaries = [c for c in detail["contacts"] if c["is_primary"]]
    assert len(primaries) == 1
    assert primaries[0]["name"] == "Meera Joshi"
    assert CustomerContact.objects.filter(customer_id=cust_id, is_primary=True).count() == 1

    # Record a transaction against this customer
    tx_resp = client.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": cust_id,
                "description": "CNC machined hubs (batch 4)",
                "reference_number": "DC-2026-44",
                "amount": "24500.50",
                "occurred_on": "2026-10-01",
                "credit_days": 60,
                "terms_written": True,
            }
        ),
        content_type="application/json",
    )
    assert tx_resp.status_code == 201
    tx_body = tx_resp.json()
    assert tx_body["due_date"] == "2026-11-30"
    assert tx_body["assessment"]["exceeds_legal_cap"] is True
    assert tx_body["assessment"]["days_over_cap"] == 15

    # Deleting a customer with transactions is blocked at API and ORM/DB levels
    assert client.delete(f"/api/customers/{cust_id}").status_code == 409
    with pytest.raises(ProtectedError):
        Customer.objects.get(id=cust_id).delete()

    # Archiving works cleanly, hides from default list, blocks new sales, preserves detail
    assert client.post(f"/api/customers/{cust_id}/archive").status_code == 200
    assert client.get("/api/customers").json()["total"] == 0
    assert client.get("/api/customers?include_archived=true").json()["total"] == 1

    blocked_tx = client.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": cust_id,
                "description": "New sale while archived",
                "amount": "1000.00",
                "occurred_on": "2026-11-15",
                "credit_days": 15,
                "terms_written": False,
            }
        ),
        content_type="application/json",
    )
    assert blocked_tx.status_code == 422

    archived_detail = client.get(f"/api/customers/{cust_id}").json()
    assert archived_detail["can_delete"] is False
    assert archived_detail["total_sold_inr"] == "24500.50"
    assert archived_detail["transaction_count"] == 1

    # Restoring allows sales again
    assert client.post(f"/api/customers/{cust_id}/restore").status_code == 200
    assert client.get("/api/customers").json()["total"] == 1


@pytest.mark.integration
@pytest.mark.django_db
def test_transaction_visible_correction_and_stage3_home_summary():
    client, _ = _signup("corr@kaveri.in", "Kaveri Gears", "small")
    cust_resp = client.post(
        "/api/customers",
        data=json.dumps({"name": "Surya Agro Ltd"}),
        content_type="application/json",
    )
    cust_id = cust_resp.json()["id"]

    tx_resp = client.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": cust_id,
                "description": "Gearbox housing delivery",
                "amount": "10000.00",
                "occurred_on": "2026-11-10",
                "credit_days": 30,
                "terms_written": False,
            }
        ),
        content_type="application/json",
    )
    assert tx_resp.status_code == 201
    tx_id = tx_resp.json()["id"]
    original_recorded_at = tx_resp.json()["recorded_at"]

    # Reject float input at JSON boundary
    bad_float = client.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": cust_id,
                "description": "Float test",
                "amount": 100.5,
                "occurred_on": "2026-11-10",
                "credit_days": 15,
                "terms_written": True,
            }
        ),
        content_type="application/json",
    )
    assert bad_float.status_code == 422

    # Visible correction preserves recorded_at and logs diffs in AuditEvent
    patch_resp = client.patch(
        f"/api/transactions/{tx_id}",
        data=json.dumps(
            {
                "amount": "12500.00",
                "terms_written": True,
                "credit_days": 45,
                "correction_reason": "Signed PO received later",
            }
        ),
        content_type="application/json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["amount_inr"] == "12500.00"
    assert patch_resp.json()["due_date"] == "2026-12-25"
    assert patch_resp.json()["recorded_at"] == original_recorded_at

    history = client.get(f"/api/transactions/{tx_id}/history").json()
    assert history["total"] == 2
    actions = [h["action"] for h in history["items"]]
    assert actions == ["transaction.corrected", "transaction.created"]
    assert history["items"][0]["changes"]["amount"] == {"before": "10000.00", "after": "12500.00"}

    # Home transitions automatically to stage3_overview and workspace search finds both
    home = client.get("/api/business/home").json()
    assert home["mode"] == "stage3_overview"
    assert home["capabilities"]["parties"] is True
    assert home["capabilities"]["commerce"] is True
    assert home["stage3"]["customer_count"] == 1
    assert home["stage3"]["transaction_count"] == 1

    search_hits = client.get("/api/business/search?q=Surya").json()
    assert search_hits["total"] >= 2
