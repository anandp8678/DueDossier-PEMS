import json

import pytest
from django.db import models
from django.test import Client

from apps.businesses.models import Business, BusinessScopedModel
from apps.core.domain.errors import NotFound
from apps.core.domain.identifiers import compute_gstin_check_digit
from apps.core.models import AuditEvent

pytestmark = pytest.mark.integration

VALID_PW = "IsolationTest#2026"


def _gstin(stub14: str) -> str:
    return stub14 + compute_gstin_check_digit(stub14)


def _signup(
    email: str,
    business_name: str,
    *,
    enterprise_type: str = "micro",
    gstin: str = "",
    udyam_number: str = "",
) -> tuple[Client, dict[str, object]]:
    client = Client()
    resp = client.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": email,
                "password": VALID_PW,
                "business_name": business_name,
                "enterprise_type": enterprise_type,
                "gstin": gstin,
                "udyam_number": udyam_number,
            }
        ),
        content_type="application/json",
    )
    assert resp.status_code == 201
    return client, resp.json()["business"]


@pytest.mark.django_db
def test_business_a_cannot_see_or_modify_business_b():
    gst_a = _gstin("27AAAAA1111A1Z")
    gst_b = _gstin("29BBBBB2222B1Z")
    client_a, biz_a = _signup(
        "a@biz-a.in",
        "Business A Micro",
        enterprise_type="micro",
        gstin=gst_a,
        udyam_number="UDYAM-MH-01-0000001",
    )
    client_b, biz_b = _signup(
        "b@biz-b.in",
        "Business B Small",
        enterprise_type="small",
        gstin=gst_b,
        udyam_number="UDYAM-KA-02-0000002",
    )

    # Business A only sees A; Business B only sees B
    res_a = client_a.get("/api/business")
    assert res_a.status_code == 200
    assert res_a.json()["id"] == biz_a["id"]
    assert res_a.json()["name"] == "Business A Micro"
    assert "Business B" not in res_a.content.decode()

    res_b = client_b.get("/api/business")
    assert res_b.status_code == 200
    assert res_b.json()["id"] == biz_b["id"]
    assert res_b.json()["name"] == "Business B Small"

    # Attempting to inject Business B's ID in PATCH payload is rejected with 422
    forged = client_a.patch(
        "/api/business",
        data=json.dumps({"business_id": biz_b["id"], "name": "Hijacked B"}),
        content_type="application/json",
    )
    assert forged.status_code == 422

    # Attempting to probe Business B's ID in URL returns uniform 404
    assert client_a.get(f"/api/business/{biz_b['id']}").status_code == 404
    assert client_a.get(f"/api/businesses/{biz_b['id']}").status_code == 404
    assert client_a.patch(
        f"/api/business/{biz_b['id']}",
        data=json.dumps({"name": "Hijacked"}),
        content_type="application/json",
    ).status_code == 404

    # Business B remains completely unchanged in PostgreSQL
    b_db = Business.objects.get(id=biz_b["id"])
    assert b_db.name == "Business B Small"

    # Workspace home & search endpoints are strictly scoped to each business
    home_a = client_a.get("/api/business/home")
    assert home_a.status_code == 200
    assert home_a.json()["business"]["id"] == biz_a["id"]
    assert home_a.json()["mode"] == "onboarding"
    assert "Business B" not in home_a.content.decode()

    search_a = client_a.get("/api/business/search?q=Business")
    assert search_a.status_code == 200
    assert "Business A Micro" in search_a.content.decode()
    assert "Business B Small" not in search_a.content.decode()

    # Cross-tenant customer & transaction isolation (always uniform 404)
    cust_b_resp = client_b.post(
        "/api/customers",
        data=json.dumps({"name": "Secret B Customer"}),
        content_type="application/json",
    )
    assert cust_b_resp.status_code == 201
    cust_b_id = cust_b_resp.json()["id"]
    tx_b_resp = client_b.post(
        "/api/transactions",
        data=json.dumps(
            {
                "customer_id": cust_b_id,
                "description": "Secret B Sale",
                "amount": "9000.00",
                "occurred_on": "2026-11-15",
                "credit_days": 30,
                "terms_written": True,
            }
        ),
        content_type="application/json",
    )
    assert tx_b_resp.status_code == 201
    tx_b_id = tx_b_resp.json()["id"]

    assert client_a.get(f"/api/customers/{cust_b_id}").status_code == 404
    assert (
        client_a.patch(
            f"/api/customers/{cust_b_id}",
            data=json.dumps({"name": "Hijacked"}),
            content_type="application/json",
        ).status_code
        == 404
    )
    assert client_a.post(f"/api/customers/{cust_b_id}/archive").status_code == 404
    assert client_a.delete(f"/api/customers/{cust_b_id}").status_code == 404
    assert (
        client_a.post(
            "/api/transactions",
            data=json.dumps(
                {
                    "customer_id": cust_b_id,
                    "description": "Cross tenant tx",
                    "amount": "500.00",
                    "occurred_on": "2026-11-20",
                    "credit_days": 15,
                    "terms_written": False,
                }
            ),
            content_type="application/json",
        ).status_code
        == 404
    )
    assert client_a.get(f"/api/transactions/{tx_b_id}").status_code == 404
    assert client_a.get(f"/api/transactions/{tx_b_id}/history").status_code == 404
    assert "Secret B" not in client_a.get("/api/customers").content.decode()
    assert "Secret B" not in client_a.get("/api/transactions").content.decode()


@pytest.mark.django_db
def test_business_a_cannot_see_business_b_diary_or_unknown_events():
    client_a, biz_a = _signup("alpha@a.in", "Alpha Works")
    client_b, biz_b = _signup("beta@b.in", "Beta Works")

    # Activity on B: edit profile + failed login
    patch_b = client_b.patch(
        "/api/business",
        data=json.dumps({"name": "Beta Works Updated"}),
        content_type="application/json",
    )
    assert patch_b.status_code == 200
    Client().post(
        "/api/auth/login",
        data=json.dumps({"email": "beta@b.in", "password": "wrong"}),
        content_type="application/json",
    )
    # Unknown email failed login (business_id=None)
    Client().post(
        "/api/auth/login",
        data=json.dumps({"email": "ghost@nowhere.in", "password": "wrong"}),
        content_type="application/json",
    )

    diary_a = client_a.get("/api/business/audit")
    assert diary_a.status_code == 200
    body_a = diary_a.json()
    assert body_a["total"] == 2  # only business.created + auth.signed_up for A
    serialized = json.dumps(body_a)
    assert "beta@b.in" not in serialized
    assert "Beta Works" not in serialized
    assert "ghost@nowhere.in" not in serialized

    # Verify audit endpoint does not expose mutation methods
    event_a_id = body_a["items"][0]["id"]
    assert client_a.delete("/api/business/audit").status_code in (404, 405)
    assert client_a.patch("/api/business/audit").status_code in (404, 405)
    assert client_a.delete(f"/api/business/audit/{event_a_id}").status_code == 404


@pytest.mark.django_db
def test_business_profile_edit_writes_diff_to_diary_and_no_op_skips_duplicate():
    client_a, _ = _signup("owner@edit.in", "Original Name", enterprise_type="micro")

    updated = client_a.patch(
        "/api/business",
        data=json.dumps(
            {
                "name": "  Updated   Name ",
                "enterprise_type": "small",
                "udyam_number": "udyam-dl-02-0000999",
            }
        ),
        content_type="application/json",
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Updated Name"
    assert updated.json()["enterprise_type"] == "small"
    assert updated.json()["udyam_number"] == "UDYAM-DL-02-0000999"

    # Re-sending identical values creates no spurious diary event
    noop = client_a.patch(
        "/api/business",
        data=json.dumps({"name": "Updated Name"}),
        content_type="application/json",
    )
    assert noop.status_code == 200

    audit_resp = client_a.get("/api/business/audit").json()
    update_events = [e for e in audit_resp["items"] if e["action"] == "business.updated"]
    assert len(update_events) == 1
    assert update_events[0]["changes"] == {
        "name": {"before": "Original Name", "after": "Updated Name"},
        "enterprise_type": {"before": "micro", "after": "small"},
        "udyam_number": {"before": "", "after": "UDYAM-DL-02-0000999"},
    }


@pytest.mark.django_db
def test_duplicate_gstin_conflict_never_leaks_other_business_details():
    gst_b = _gstin("27CCCCC3333C1Z")
    _signup("b@dup.in", "Secret Rival Business", gstin=gst_b)
    client_a, _ = _signup("a@dup.in", "Owner A Business")

    res = client_a.patch(
        "/api/business",
        data=json.dumps({"gstin": gst_b}),
        content_type="application/json",
    )
    assert res.status_code == 409
    assert "Secret Rival" not in res.content.decode()
    assert "b@dup.in" not in res.content.decode()


@pytest.mark.django_db
def test_unauthenticated_and_missing_csrf_requests_are_rejected():
    anon = Client()
    assert anon.get("/api/business").status_code == 401
    assert anon.patch(
        "/api/business",
        data=json.dumps({"name": "Hack"}),
        content_type="application/json",
    ).status_code == 401
    assert anon.get("/api/business/audit").status_code == 401
    assert anon.get("/api/business/home").status_code == 401
    assert anon.get("/api/business/search?q=business").status_code == 401
    assert anon.get("/api/customers").status_code == 401
    assert anon.get("/api/transactions").status_code == 401

    csrf_client = Client(enforce_csrf_checks=True)
    tok = csrf_client.get("/api/csrf").cookies["csrftoken"].value
    r = csrf_client.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": "csrfbiz@test.in",
                "password": VALID_PW,
                "business_name": "CSRF Biz",
                "enterprise_type": "micro",
            }
        ),
        content_type="application/json",
        headers={"X-CSRFToken": tok},
    )
    assert r.status_code == 201
    # PATCH without X-CSRFToken must fail with 403
    no_csrf = csrf_client.patch(
        "/api/business",
        data=json.dumps({"name": "New Name"}),
        content_type="application/json",
    )
    assert no_csrf.status_code == 403


@pytest.mark.django_db
def test_session_switch_isolates_business_context():
    client = Client()
    client.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": "one@switch.in",
                "password": VALID_PW,
                "business_name": "Business One",
                "enterprise_type": "micro",
            }
        ),
        content_type="application/json",
    )
    assert client.get("/api/business").json()["name"] == "Business One"
    client.post("/api/auth/logout")
    assert client.get("/api/business").status_code == 401

    Client().post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": "two@switch.in",
                "password": VALID_PW,
                "business_name": "Business Two",
                "enterprise_type": "small",
            }
        ),
        content_type="application/json",
    )
    client.post(
        "/api/auth/login",
        data=json.dumps({"email": "two@switch.in", "password": VALID_PW}),
        content_type="application/json",
    )
    assert client.get("/api/business").json()["name"] == "Business Two"


def test_business_scoped_model_queryset_raises_not_found_across_tenants(monkeypatch):
    class SampleRecord(BusinessScopedModel):
        title = models.CharField(max_length=50)

        class Meta:
            app_label = "businesses"
            managed = False

    biz_a = Business(name="A", enterprise_type="micro")
    biz_b = Business(name="B", enterprise_type="small")

    qs = SampleRecord.objects.for_business(biz_a.id)
    assert str(biz_a.id) in str(qs.query)
    assert str(biz_b.id) not in str(qs.query)

    # Simulate cross-tenant DoesNotExist returning uniform NotFound (404), never 403
    def fake_get(**kwargs):
        raise SampleRecord.DoesNotExist()

    monkeypatch.setattr(qs.__class__, "get", lambda self, **kw: fake_get(**kw))
    with pytest.raises(NotFound):
        qs.get_for_business(biz_a.id, AuditEvent().id)
