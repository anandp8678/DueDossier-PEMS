"""Domain error taxonomy. Mapped to the standard API error format at the boundary."""

from __future__ import annotations

from typing import Any


class DomainError(Exception):
    code = "domain_error"
    status = 400

    def __init__(self, message: str, *, details: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.details = details or {}


class ValidationFailed(DomainError):
    code, status = "validation_failed", 422


class NotFound(DomainError):
    code, status = "not_found", 404


class PermissionDenied(DomainError):
    code, status = "permission_denied", 403


class Conflict(DomainError):
    code, status = "conflict", 409


class AuthenticationFailed(DomainError):
    code, status = "invalid_credentials", 401


class AccountLocked(DomainError):
    code, status = "account_locked", 429
