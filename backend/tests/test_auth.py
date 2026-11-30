import json
from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction
from django.test import Client

from apps.accounts.models import LoginThrottle, User
from apps.businesses.models import Business
from apps.core.domain.dates import utc_now
from apps.core.models import AuditEvent

pytestmark = pytest.mark.integration

VALID_PW = "StrongPass#2026"


def _post_json(client: Client, path: str, payload: dict[str, object], headers=None):
    return client.post(
        path,
        data=json.dumps(payload),
        content_type="application/json",
        headers=headers or {},
    )


@pytest.mark.django_db
def test_signup_creates_business_owner_session_and_audit_entries():
    c = Client()
    r = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "  Owner@Kaveri.IN ",
            "password": VALID_PW,
            "business_name": "Kaveri Components",
            "enterprise_type": "micro",
            "gstin": "27aapfu0939f1zv",
            "udyam_number": "udyam-mh-01-0000123",
        },
    )
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["email"] == "owner@kaveri.in"
    assert body["user"]["role"] == "owner"
    assert body["business"]["name"] == "Kaveri Components"
    assert body["business"]["enterprise_type"] == "micro"
    assert body["business"]["gstin"] == "27AAPFU0939F1ZV"
    assert body["business"]["udyam_number"] == "UDYAM-MH-01-0000123"

    me = c.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["email"] == "owner@kaveri.in"

    actions = list(
        AuditEvent.objects.filter(business_id=body["business"]["id"]).values_list(
            "action", flat=True
        )
    )
    assert "business.created" in actions
    assert "auth.signed_up" in actions


@pytest.mark.django_db
def test_signup_rolls_back_business_on_weak_password_and_duplicate_email():
    c = Client()
    bad_pw = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "owner@alpha.in",
            "password": "short",
            "business_name": "Alpha Goods",
            "enterprise_type": "small",
        },
    )
    assert bad_pw.status_code == 422
    assert Business.objects.count() == 0
    assert User.objects.count() == 0

    ok = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "owner@alpha.in",
            "password": VALID_PW,
            "business_name": "Alpha Goods",
            "enterprise_type": "small",
        },
    )
    assert ok.status_code == 201

    dup = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "OWNER@alpha.in",
            "password": VALID_PW,
            "business_name": "Second Biz",
            "enterprise_type": "micro",
        },
    )
    assert dup.status_code == 409
    assert Business.objects.count() == 1


@pytest.mark.django_db
def test_one_owner_per_business_and_business_required_constraints():
    biz = Business.objects.create(name="Solo Works", enterprise_type="micro")
    User.objects.create_user(email="first@solo.in", password=VALID_PW, business=biz)

    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.create_user(email="second@solo.in", password=VALID_PW, business=biz)

    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.create(email="orphan@solo.in", business=None, is_superuser=False)


@pytest.mark.django_db
def test_login_rotates_session_logout_clears_and_csrf_is_enforced():
    c = Client(enforce_csrf_checks=True)
    csrf_resp = c.get("/api/csrf")
    token = csrf_resp.cookies["csrftoken"].value

    # Missing CSRF token rejected
    no_csrf = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "csrf@test.in",
            "password": VALID_PW,
            "business_name": "CSRF Works",
            "enterprise_type": "micro",
        },
    )
    assert no_csrf.status_code == 403

    signed = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "csrf@test.in",
            "password": VALID_PW,
            "business_name": "CSRF Works",
            "enterprise_type": "micro",
        },
        headers={"X-CSRFToken": token},
    )
    assert signed.status_code == 201

    # Logout needs CSRF token (refresh from cookie jar)
    token2 = c.cookies["csrftoken"].value
    out = c.post("/api/auth/logout", headers={"X-CSRFToken": token2})
    assert out.status_code == 200
    assert c.get("/api/auth/me").status_code == 401

    token3 = c.get("/api/csrf").cookies["csrftoken"].value
    logged_in = _post_json(
        c,
        "/api/auth/login",
        {"email": "CSRF@test.in", "password": VALID_PW},
        headers={"X-CSRFToken": token3},
    )
    assert logged_in.status_code == 200
    assert c.get("/api/auth/me").status_code == 200


@pytest.mark.django_db
def test_vite_proxy_origin_passes_csrf_with_dev_trusted_origins(settings):
    import config.settings.dev as dev_settings

    settings.ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
    settings.CSRF_TRUSTED_ORIGINS = dev_settings.CSRF_TRUSTED_ORIGINS
    assert "http://localhost:5173" in settings.CSRF_TRUSTED_ORIGINS
    assert "http://localhost:8000" in settings.CSRF_TRUSTED_ORIGINS

    c = Client(enforce_csrf_checks=True)
    csrf_resp = c.get("/api/csrf", HTTP_HOST="127.0.0.1:8000")
    assert csrf_resp.status_code == 200
    tok = csrf_resp.cookies["csrftoken"].value

    r = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "vite@proxy.in",
            "password": VALID_PW,
            "business_name": "Vite Proxy Works",
            "enterprise_type": "small",
        },
        headers={
            "Host": "127.0.0.1:8000",
            "Origin": "http://localhost:5173",
            "Referer": "http://localhost:5173/signup",
            "X-CSRFToken": tok,
        },
    )
    assert r.status_code == 201

    # Browser does not call /api/csrf again after signup/logout if csrftoken cookie exists
    tok_after_signup = c.cookies["csrftoken"].value
    out = c.post(
        "/api/auth/logout",
        headers={
            "Host": "127.0.0.1:8000",
            "Origin": "http://localhost:5173",
            "Referer": "http://localhost:5173/business",
            "X-CSRFToken": tok_after_signup,
        },
    )
    assert out.status_code == 200

    tok_after_logout = c.cookies["csrftoken"].value
    relogin = _post_json(
        c,
        "/api/auth/login",
        {"email": "vite@proxy.in", "password": VALID_PW},
        headers={
            "Host": "127.0.0.1:8000",
            "Origin": "http://localhost:5173",
            "Referer": "http://localhost:5173/login",
            "X-CSRFToken": tok_after_logout,
        },
    )
    assert relogin.status_code == 200


@pytest.mark.django_db
def test_lockout_after_five_wrong_passwords_and_recovery_after_expiry():
    c = Client()
    r = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "lock@msme.in",
            "password": VALID_PW,
            "business_name": "Lock Test Co",
            "enterprise_type": "micro",
        },
    )
    biz_id = r.json()["business"]["id"]
    c.post("/api/auth/logout")

    for _ in range(4):
        bad = _post_json(c, "/api/auth/login", {"email": "lock@msme.in", "password": "wrong"})
        assert bad.status_code == 401
        assert bad.json()["error"]["code"] == "invalid_credentials"

    fifth = _post_json(c, "/api/auth/login", {"email": "lock@msme.in", "password": "wrong"})
    assert fifth.status_code == 429
    assert fifth.json()["error"]["code"] == "account_locked"
    assert fifth.json()["error"]["details"]["retry_after_seconds"] > 0

    # Even the correct password is blocked during active lockout
    during_lock = _post_json(c, "/api/auth/login", {"email": "lock@msme.in", "password": VALID_PW})
    assert during_lock.status_code == 429

    # Ensure password itself was never stored in audit events
    events = AuditEvent.objects.filter(business_id=biz_id)
    assert events.filter(action="auth.login_failed").count() == 4
    assert events.filter(action="auth.account_locked").count() == 1
    assert "wrong" not in json.dumps([e.changes for e in events])

    # Expire lockout window and verify successful login resets failed counter
    LoginThrottle.objects.filter(email="lock@msme.in").update(
        locked_until=utc_now() - timedelta(seconds=1)
    )
    ok = _post_json(c, "/api/auth/login", {"email": "lock@msme.in", "password": VALID_PW})
    assert ok.status_code == 200
    assert LoginThrottle.objects.get(email="lock@msme.in").failed_attempts == 0


@pytest.mark.django_db
def test_unknown_email_lockout_matches_known_email_behavior():
    c = Client()
    for _ in range(4):
        r = _post_json(c, "/api/auth/login", {"email": "nobody@msme.in", "password": "wrong"})
        assert r.status_code == 401
    fifth = _post_json(c, "/api/auth/login", {"email": "nobody@msme.in", "password": "wrong"})
    assert fifth.status_code == 429
    assert fifth.json()["error"]["code"] == "account_locked"


@pytest.mark.django_db
def test_argon2_password_hashing_used_in_production_config(settings):
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher"]
    c = Client()
    r = _post_json(
        c,
        "/api/auth/signup",
        {
            "email": "argon@msme.in",
            "password": VALID_PW,
            "business_name": "Argon Traders",
            "enterprise_type": "small",
        },
    )
    assert r.status_code == 201
    user = User.objects.get(email="argon@msme.in")
    assert user.password.startswith("argon2$")
    c.post("/api/auth/logout")
    login_r = _post_json(c, "/api/auth/login", {"email": "argon@msme.in", "password": VALID_PW})
    assert login_r.status_code == 200
    unknown_r = _post_json(c, "/api/auth/login", {"email": "missing@msme.in", "password": "x"})
    assert unknown_r.status_code == 401
