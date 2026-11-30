import json

import pytest
from django.test import Client

pytestmark = pytest.mark.integration


@pytest.mark.django_db
def test_health_and_ready():
    c = Client()
    assert c.get("/api/health").json() == {"status": "ok"}
    assert c.get("/api/ready").json() == {"status": "ready"}


def test_ready_returns_503_when_migrations_pending(monkeypatch):
    class DummyCursor:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def execute(self, sql):
            return None

    class DummyExecutor:
        class _Loader:
            class _Graph:
                @staticmethod
                def leaf_nodes():
                    return []

            graph = _Graph()

        loader = _Loader()

        def __init__(self, conn):
            pass

        def migration_plan(self, targets):
            return [("accounts", "0001_initial")]

    monkeypatch.setattr("apps.core.api.connection.cursor", lambda: DummyCursor())
    monkeypatch.setattr("apps.core.api.MigrationExecutor", DummyExecutor)
    r = Client().get("/api/ready")
    assert r.status_code == 503
    assert r.json() == {"status": "migrations_pending"}


def test_request_id_generated_and_echoed():
    c = Client()
    r = c.get("/api/health")
    assert len(r["X-Request-ID"]) >= 8
    r2 = c.get("/api/health", headers={"X-Request-ID": "abc-12345678"})
    assert r2["X-Request-ID"] == "abc-12345678"
    r3 = c.get("/api/health", headers={"X-Request-ID": "bad id\n"})
    assert r3["X-Request-ID"] != "bad id\n"


def test_security_headers():
    r = Client().get("/api/health")
    assert "default-src 'self'" in r["Content-Security-Policy"]
    assert r["X-Frame-Options"] == "DENY"
    assert r["Cache-Control"] == "no-store"


def test_unknown_api_path_is_standard_json_error():
    r = Client().get("/api/nope/nothing")
    assert r.status_code == 404
    body = json.loads(r.content)["error"]
    assert body["code"] == "not_found" and body["request_id"] == r["X-Request-ID"]


def test_csrf_cookie_set():
    r = Client().get("/api/csrf")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
    assert "csrftoken" in r.cookies


def test_spa_fallback_when_unbuilt():
    r = Client().get("/dashboard/anything")
    assert r.status_code in (200, 404)  # 404 only if frontend not built


def test_openapi_schema_exposed():
    r = Client().get("/api/openapi.json")
    assert r.status_code == 200
    assert "/api/health" in r.json()["paths"]


def test_spa_served_when_built(tmp_path, settings):
    (tmp_path / "index.html").write_text("<html>spa</html>")
    settings.FRONTEND_DIST = tmp_path
    r = Client().get("/cases/123")
    assert r.status_code == 200 and b"spa" in b"".join(r.streaming_content)
    assert r["Cache-Control"] == "no-cache"
