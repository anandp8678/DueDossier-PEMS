import importlib

import pytest
from django.core.exceptions import ImproperlyConfigured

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
