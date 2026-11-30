"""Session authentication backend and Django Ninja auth guard."""

from __future__ import annotations

import logging
from typing import Any

from django.conf import settings
from django.contrib.auth.backends import ModelBackend
from django.http import HttpRequest
from ninja.security.apikey import APIKeyCookie
from ninja.utils import check_csrf

from apps.accounts.models import User
from apps.core.context import ActorContext
from apps.core.domain.errors import PermissionDenied

log = logging.getLogger("apps.accounts.auth")


def require_csrf(request: HttpRequest) -> None:
    """Enforce Django CSRF validation on public state-changing API endpoints."""
    if check_csrf(request) is not None:
        log.warning(
            "CSRF rejected: path=%s host=%s origin=%s",
            request.path,
            request.META.get("HTTP_HOST", "-"),
            request.META.get("HTTP_ORIGIN", "-"),
        )
        raise PermissionDenied("CSRF check failed")


class SessionUserBackend(ModelBackend):
    """Preloads the user's business during session resolution to avoid extra queries."""

    def get_user(self, user_id: Any) -> User | None:
        try:
            user = User.objects.select_related("business").get(pk=user_id)
        except User.DoesNotExist:
            return None
        return user if self.user_can_authenticate(user) else None


class SessionAuth(APIKeyCookie):
    """Session-cookie + CSRF authenticator returning a tenant-bound ActorContext."""

    param_name: str = settings.SESSION_COOKIE_NAME

    def __init__(self) -> None:
        super().__init__(csrf=True)

    def _get_key(self, request: HttpRequest) -> str | None:
        if self.csrf and not getattr(request, "_ninja_csrf_exempt", False):
            require_csrf(request)
        return request.COOKIES.get(self.param_name)

    def authenticate(self, request: HttpRequest, key: str | None) -> ActorContext | None:
        user = getattr(request, "user", None)
        if not isinstance(user, User) or not user.is_authenticated or not user.is_active:
            return None
        if user.business_id is None or user.business is None or not user.business.is_active:
            return None
        return ActorContext(
            user_id=user.id,
            business_id=user.business_id,
            actor_email=user.email,
            role=user.role,
        )
