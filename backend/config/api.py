import logging

from django.conf import settings
from django.db import OperationalError, ProgrammingError
from django.http import HttpRequest, HttpResponse
from ninja import NinjaAPI
from ninja.errors import AuthenticationError, HttpError, ValidationError

from apps.accounts.api import router as auth_router
from apps.accounts.auth import SessionAuth
from apps.businesses.api import router as business_router
from apps.commerce.api import router as transactions_router
from apps.communications.api import router as communications_router
from apps.core.api import router as core_router
from apps.core.domain.errors import DomainError
from apps.evidence.api import router as evidence_router
from apps.parties.api import router as customers_router
from apps.receivables.api import invoices_router, payments_router, receivables_router

log = logging.getLogger("api")

api = NinjaAPI(title="DueDossier-PEMS API", version="0.1.0", urls_namespace="api")
api.add_router("", core_router)
api.add_router("/auth", auth_router)
api.add_router("/business", business_router, auth=SessionAuth())
api.add_router("/customers", customers_router, auth=SessionAuth())
api.add_router("/transactions", transactions_router, auth=SessionAuth())
api.add_router("/invoices", invoices_router, auth=SessionAuth())
api.add_router("/payments", payments_router, auth=SessionAuth())
api.add_router("/receivables", receivables_router, auth=SessionAuth())
api.add_router("/evidence", evidence_router, auth=SessionAuth())
api.add_router("/communications", communications_router, auth=SessionAuth())


def _err(
    request: HttpRequest, status: int, code: str, message: str, details: object = None
) -> HttpResponse:
    body = {
        "error": {
            "code": code,
            "message": message,
            "details": details or {},
            "request_id": getattr(request, "request_id", "-"),
        }
    }
    return api.create_response(request, body, status=status)


@api.exception_handler(DomainError)
def domain_error(request: HttpRequest, exc: DomainError) -> HttpResponse:
    return _err(request, exc.status, exc.code, exc.message, exc.details)


@api.exception_handler(ValidationError)
def validation_error(request: HttpRequest, exc: ValidationError) -> HttpResponse:
    return _err(request, 422, "validation_failed", "Invalid request", {"errors": exc.errors})


@api.exception_handler(AuthenticationError)
def auth_error(request: HttpRequest, exc: AuthenticationError) -> HttpResponse:
    return _err(request, 401, "unauthenticated", "Authentication required")


@api.exception_handler(HttpError)
def http_error(request: HttpRequest, exc: HttpError) -> HttpResponse:
    return _err(request, exc.status_code, "http_error", str(exc))


@api.exception_handler(Exception)
def unhandled(request: HttpRequest, exc: Exception) -> HttpResponse:
    log.exception("unhandled error")
    details: dict[str, object] | None = None
    if settings.DEBUG:
        details = {"exception": type(exc).__name__}
        msg = str(exc).lower()
        if isinstance(exc, ProgrammingError) and "does not exist" in msg:
            details["hint"] = "Database tables are missing; run `python manage.py migrate`."
        elif isinstance(exc, OperationalError):
            details["hint"] = "Cannot connect to PostgreSQL; check POSTGRES_* settings."
    return _err(request, 500, "internal_error", "Something went wrong", details)
