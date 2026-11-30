"""Authenticated actor context shared across apps without cross-app imports."""

from __future__ import annotations

import ipaddress
from dataclasses import dataclass
from uuid import UUID

from django.http import HttpRequest
from ninja.errors import AuthenticationError


@dataclass(frozen=True, slots=True)
class ActorContext:
    user_id: UUID
    business_id: UUID
    actor_email: str
    role: str


def get_actor(request: HttpRequest) -> ActorContext:
    """Extract the verified ActorContext populated by SessionAuth."""
    auth = getattr(request, "auth", None)
    if not isinstance(auth, ActorContext):
        raise AuthenticationError()
    return auth


def get_client_ip(request: HttpRequest) -> str | None:
    """Extract a validated client IP from REMOTE_ADDR without trusting spoofable headers."""
    raw = request.META.get("REMOTE_ADDR")
    if not isinstance(raw, str) or not raw.strip():
        return None
    try:
        return str(ipaddress.ip_address(raw.strip()))
    except ValueError:
        return None
