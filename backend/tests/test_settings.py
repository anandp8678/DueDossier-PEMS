import importlib
import json

import pytest
from django.core.exceptions import ImproperlyConfigured
from django.db import ProgrammingError
from django.test import RequestFactory

from config.api import unhandled
from config.settings import env


def test_missing_required(monkeypatch):
    monkeypatch.delenv("X_REQ", raising=False)
    with pytest.raises(ImproperlyConfigured):
        env.get_str("X_REQ")


@pytest.mark.parametrize("raw,val", [("true", True), ("0", False), ("YES", True), ("off", False)])
def test_bool(monkeypatch, raw, val):
    monkeypatch.setenv("X_B", raw)
    assert env.get_bool("X_B") is val


def test_bool_invalid(monkeypatch):
    monkeypatch.setenv("X_B", "maybe")
    with pytest.raises(ImproperlyConfigured):
        env.get_bool("X_B")


def test_prod_rejects_weak_secret(monkeypatch):
    monkeypatch.setenv("DJANGO_SECRET_KEY", "short")
    monkeypatch.setenv("DJANGO_ALLOWED_HOSTS", "example.com")
    with pytest.raises(ImproperlyConfigured):
        import config.settings.prod as prod

        importlib.reload(prod)


def test_prod_rejects_default_hosts(monkeypatch):
    monkeypatch.setenv("DJANGO_SECRET_KEY", "x" * 60)
    monkeypatch.setenv("DJANGO_ALLOWED_HOSTS", "localhost")
    with pytest.raises(ImproperlyConfigured):
        import config.settings.prod as prod

        importlib.reload(prod)


def test_load_dotenv_if_present(tmp_path, monkeypatch):
    monkeypatch.delenv("TEST_DOTENV_A", raising=False)
    monkeypatch.setenv("TEST_DOTENV_EXISTING", "from-shell")
    dotenv = tmp_path / ".env"
    dotenv.write_text(
        "# comment\n"
        "TEST_DOTENV_A='alpha'\n"
        'export TEST_DOTENV_B="beta"\n'
        "TEST_DOTENV_EXISTING=from-file\n",
        encoding="utf-8",
    )
    env.load_dotenv_if_present(dotenv)
    env.load_dotenv_if_present(tmp_path / "missing.env")
    assert env.get_str("TEST_DOTENV_A") == "alpha"
    assert env.get_str("TEST_DOTENV_B") == "beta"
    assert env.get_str("TEST_DOTENV_EXISTING") == "from-shell"


def test_unhandled_error_details_only_in_debug(settings):
    req = RequestFactory().get("/api/auth/login")
    exc = ProgrammingError('relation "accounts_loginthrottle" does not exist')

    settings.DEBUG = False
    prod_resp = unhandled(req, exc)
    assert json.loads(prod_resp.content)["error"]["details"] == {}

    settings.DEBUG = True
    dev_resp = unhandled(req, exc)
    details = json.loads(dev_resp.content)["error"]["details"]
    assert details["exception"] == "ProgrammingError"
    assert "migrate" in details["hint"]
