import json

import pytest
from django.core.management import call_command
from django.db.migrations.loader import MigrationLoader
from django.test import Client

import config.settings.dev as dev_settings

pytestmark = pytest.mark.integration

VALID_PW = "FlowVerify#2026"


def test_migration_graph_has_single_clean_leaves():
    loader = MigrationLoader(None, ignore_no_migrations=True)
    assert loader.detect_conflicts() == {}
    assert loader.graph.leaf_nodes("core") == [("core", "0001_initial")]
    assert loader.graph.leaf_nodes("businesses") == [("businesses", "0001_initial")]
    assert loader.graph.leaf_nodes("accounts") == [("accounts", "0001_initial")]
    assert loader.graph.leaf_nodes("parties") == [("parties", "0001_initial")]
    assert loader.graph.leaf_nodes("commerce") == [("commerce", "0001_initial")]
    assert loader.graph.leaf_nodes("evidence") == [("evidence", "0001_initial")]
    assert loader.graph.leaf_nodes("communications") == [("communications", "0001_initial")]
    assert loader.graph.leaf_nodes("receivables") == [("receivables", "0002_payments")]


@pytest.mark.django_db(transaction=True)
def test_stage1_to_stage2_migration_upgrade_path():
    # Roll back Stage 6/5/4/3/2 apps while keeping Stage 1 (auth, contenttypes, sessions).
    call_command("migrate", "receivables", "zero", verbosity=0)
    call_command("migrate", "communications", "zero", verbosity=0)
    call_command("migrate", "evidence", "zero", verbosity=0)
    call_command("migrate", "commerce", "zero", verbosity=0)
    call_command("migrate", "parties", "zero", verbosity=0)
    call_command("migrate", "accounts", "zero", verbosity=0)
    call_command("migrate", "businesses", "zero", verbosity=0)
    call_command("migrate", "core", "zero", verbosity=0)

    # Re-apply Stage 2..5 cleanly on top of Stage 1 tables.
    call_command("migrate", verbosity=0)


@pytest.mark.django_db
def test_full_dev_auth_profile_and_diary_flow(settings):
    settings.DEBUG = True
    settings.ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
    settings.CSRF_TRUSTED_ORIGINS = dev_settings.CSRF_TRUSTED_ORIGINS
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher"]

    c = Client(enforce_csrf_checks=True)
    headers_base = {
        "Host": "localhost:5173",
        "Origin": "http://localhost:5173",
        "Referer": "http://localhost:5173/",
    }

    assert c.get("/api/ready", HTTP_HOST="localhost:5173").json() == {"status": "ready"}
    csrf_resp = c.get("/api/csrf", HTTP_HOST="localhost:5173")
    assert csrf_resp.status_code == 200
    tok = csrf_resp.cookies["csrftoken"].value

    signup = c.post(
        "/api/auth/signup",
        data=json.dumps(
            {
                "email": "flow@kaveri.in",
                "password": VALID_PW,
                "business_name": "Kaveri Components",
                "enterprise_type": "micro",
            }
        ),
        content_type="application/json",
        headers={**headers_base, "X-CSRFToken": tok},
    )
    assert signup.status_code == 201
    assert c.get("/api/business", HTTP_HOST="localhost:5173").status_code == 200

    tok = c.cookies["csrftoken"].value
    assert c.post(
        "/api/auth/logout",
        headers={**headers_base, "X-CSRFToken": tok},
    ).status_code == 200
    assert c.get("/api/business", HTTP_HOST="localhost:5173").status_code == 401

    tok = c.cookies["csrftoken"].value
    bad_login = c.post(
        "/api/auth/login",
        data=json.dumps({"email": "flow@kaveri.in", "password": "wrong-password"}),
        content_type="application/json",
        headers={**headers_base, "X-CSRFToken": tok},
    )
    assert bad_login.status_code == 401

    tok = c.cookies["csrftoken"].value
    good_login = c.post(
        "/api/auth/login",
        data=json.dumps({"email": "flow@kaveri.in", "password": VALID_PW}),
        content_type="application/json",
        headers={**headers_base, "X-CSRFToken": tok},
    )
    assert good_login.status_code == 200

    tok = c.cookies["csrftoken"].value
    edited = c.patch(
        "/api/business",
        data=json.dumps({"name": "Kaveri Precision LLP", "enterprise_type": "small"}),
        content_type="application/json",
        headers={**headers_base, "X-CSRFToken": tok},
    )
    assert edited.status_code == 200
    assert edited.json()["name"] == "Kaveri Precision LLP"

    diary = c.get("/api/business/audit", HTTP_HOST="localhost:5173").json()
    actions = [item["action"] for item in diary["items"]]
    assert "business.created" in actions
    assert "auth.signed_up" in actions
    assert "auth.logged_out" in actions
    assert "auth.login_failed" in actions
    assert "auth.logged_in" in actions
    assert "business.updated" in actions
