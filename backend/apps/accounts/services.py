"""Authentication, atomic onboarding signup, and PostgreSQL-backed lockout services."""

from __future__ import annotations

from datetime import timedelta
from functools import lru_cache

from django.conf import settings
from django.contrib.auth import login, logout
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.http import HttpRequest

from apps.accounts.models import LoginThrottle, User, UserRole
from apps.businesses.models import Business
from apps.businesses.services import create_business
from apps.core.audit import record_audit_event
from apps.core.context import ActorContext, get_client_ip
from apps.core.domain.dates import utc_now
from apps.core.domain.errors import AccountLocked, AuthenticationFailed, Conflict, ValidationFailed
from apps.core.domain.identifiers import normalize_email

_AUTH_BACKEND = "apps.accounts.auth.SessionUserBackend"


@lru_cache(maxsize=4)
def _dummy_hash(hasher_path: str) -> str:
    # Keyed by primary hasher setting so timing matches real checks in both prod and tests.
    return make_password("duedossier-timing-guard")


def _validate_signup_password(password: str, email: str) -> None:
    if not password:
        raise ValidationFailed(
            "Password is required",
            details={"fields": {"password": "Password is required"}},
        )
    probe = User(email=email)
    try:
        validate_password(password, user=probe)
    except DjangoValidationError as exc:
        msg = " ".join(exc.messages)
        raise ValidationFailed(msg, details={"fields": {"password": msg}}) from exc


def signup_business_and_owner(
    request: HttpRequest,
    *,
    email: str,
    password: str,
    business_name: str,
    enterprise_type: str,
    gstin: str = "",
    udyam_number: str = "",
) -> tuple[User, Business]:
    """Atomically create Business + owner User, write diary entries, and start a session."""
    clean_email = normalize_email(email)
    _validate_signup_password(password, clean_email)

    req_id = getattr(request, "request_id", None) or ""
    ip_addr = get_client_ip(request)

    with transaction.atomic():
        if User.objects.filter(email=clean_email).exists():
            raise Conflict(
                "An account with this email already exists",
                details={"fields": {"email": "An account with this email already exists"}},
            )

        business = create_business(
            name=business_name,
            enterprise_type=enterprise_type,
            gstin=gstin,
            udyam_number=udyam_number,
            name_field="business_name",
        )

        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    email=clean_email,
                    password=password,
                    business=business,
                    role=UserRole.OWNER,
                )
        except IntegrityError as exc:
            raise Conflict(
                "An account with this email already exists",
                details={"fields": {"email": "An account with this email already exists"}},
            ) from exc

        record_audit_event(
            business_id=business.id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="business.created",
            target_type="business",
            target_id=business.id,
            summary=f"Registered business {business.name}",
            changes={
                "name": {"before": "", "after": business.name},
                "enterprise_type": {"before": "", "after": business.enterprise_type},
                "gstin": {"before": "", "after": business.gstin},
                "udyam_number": {"before": "", "after": business.udyam_number},
            },
            request_id=req_id,
            ip_address=ip_addr,
        )
        record_audit_event(
            business_id=business.id,
            actor_user_id=user.id,
            actor_email=user.email,
            action="auth.signed_up",
            target_type="user",
            target_id=user.id,
            summary=f"Created owner account ({user.email})",
            request_id=req_id,
            ip_address=ip_addr,
        )

    login(request, user, backend=_AUTH_BACKEND)
    return user, business


def _lock_throttle_row(clean_email: str) -> LoginThrottle:
    try:
        return LoginThrottle.objects.select_for_update().get(email=clean_email)
    except LoginThrottle.DoesNotExist:
        try:
            with transaction.atomic():
                created = LoginThrottle.objects.create(email=clean_email)
            return LoginThrottle.objects.select_for_update().get(pk=created.pk)
        except IntegrityError:
            return LoginThrottle.objects.select_for_update().get(email=clean_email)


def authenticate_with_lockout(
    request: HttpRequest,
    *,
    email: str,
    password: str,
) -> tuple[User, Business]:
    """Authenticate an owner by email/password with PostgreSQL-backed temporary lockout."""
    clean_email = email.strip().lower()
    if not clean_email or not password:
        raise AuthenticationFailed("Invalid email or password")

    now = utc_now()
    max_attempts: int = getattr(settings, "AUTH_MAX_FAILED_ATTEMPTS", 5)
    window = timedelta(minutes=getattr(settings, "AUTH_FAILURE_WINDOW_MINUTES", 15))
    lock_duration = timedelta(minutes=getattr(settings, "AUTH_LOCKOUT_MINUTES", 15))
    req_id = getattr(request, "request_id", None) or ""
    ip_addr = get_client_ip(request)

    lock_error: AccountLocked | None = None
    auth_error: AuthenticationFailed | None = None
    authed_user: User | None = None
    authed_business: Business | None = None

    with transaction.atomic():
        throttle = _lock_throttle_row(clean_email)

        if throttle.locked_until is not None and throttle.locked_until > now:
            remaining = max(1, int((throttle.locked_until - now).total_seconds()))
            lock_error = AccountLocked(
                "Too many failed login attempts. Try again later.",
                details={"retry_after_seconds": remaining},
            )
        else:
            if throttle.locked_until is not None or (
                throttle.first_failed_at is not None and now - throttle.first_failed_at > window
            ):
                throttle.failed_attempts = 0
                throttle.first_failed_at = None
                throttle.locked_until = None

            user = User.objects.select_related("business").filter(email=clean_email).first()
            if user is None:
                hasher = settings.PASSWORD_HASHERS[0] if settings.PASSWORD_HASHERS else "default"
                check_password(password, _dummy_hash(hasher))
                valid = False
            else:
                password_ok = user.check_password(password)
                valid = (
                    password_ok
                    and user.is_active
                    and user.business is not None
                    and user.business.is_active
                )

            if not valid:
                throttle.failed_attempts += 1
                if throttle.first_failed_at is None:
                    throttle.first_failed_at = now
                throttle.last_failed_at = now

                if throttle.failed_attempts >= max_attempts:
                    throttle.locked_until = now + lock_duration
                    throttle.save()
                    if user is not None and user.business_id is not None:
                        record_audit_event(
                            business_id=user.business_id,
                            actor_user_id=user.id,
                            actor_email=user.email,
                            action="auth.account_locked",
                            target_type="user",
                            target_id=user.id,
                            summary="Account temporarily locked after failed logins",
                            changes={
                                "failed_attempts": str(throttle.failed_attempts),
                                "locked_until": throttle.locked_until.isoformat(),
                            },
                            request_id=req_id,
                            ip_address=ip_addr,
                        )
                    lock_error = AccountLocked(
                        "Too many failed login attempts. Try again later.",
                        details={"retry_after_seconds": int(lock_duration.total_seconds())},
                    )
                else:
                    throttle.save()
                    if user is not None and user.business_id is not None:
                        record_audit_event(
                            business_id=user.business_id,
                            actor_user_id=user.id,
                            actor_email=user.email,
                            action="auth.login_failed",
                            target_type="user",
                            target_id=user.id,
                            summary="Failed login attempt",
                            changes={"attempt": str(throttle.failed_attempts)},
                            request_id=req_id,
                            ip_address=ip_addr,
                        )
                    auth_error = AuthenticationFailed("Invalid email or password")
            else:
                assert user is not None and user.business is not None
                throttle.failed_attempts = 0
                throttle.first_failed_at = None
                throttle.last_failed_at = None
                throttle.locked_until = None
                throttle.save()
                authed_user = user
                authed_business = user.business

    if lock_error is not None:
        raise lock_error
    if auth_error is not None:
        raise auth_error

    assert authed_user is not None and authed_business is not None
    login(request, authed_user, backend=_AUTH_BACKEND)
    record_audit_event(
        business_id=authed_business.id,
        actor_user_id=authed_user.id,
        actor_email=authed_user.email,
        action="auth.logged_in",
        target_type="user",
        target_id=authed_user.id,
        summary=f"Signed in ({authed_user.email})",
        request_id=req_id,
        ip_address=ip_addr,
    )
    return authed_user, authed_business


def logout_user(request: HttpRequest, actor: ActorContext) -> None:
    """Record logout in the diary and clear the server-side session."""
    record_audit_event(
        business_id=actor.business_id,
        actor_user_id=actor.user_id,
        actor_email=actor.actor_email,
        action="auth.logged_out",
        target_type="user",
        target_id=actor.user_id,
        summary=f"Signed out ({actor.actor_email})",
        request_id=getattr(request, "request_id", None) or "",
        ip_address=get_client_ip(request),
    )
    logout(request)


def get_session_details(actor: ActorContext) -> tuple[User, Business]:
    """Load the authenticated user and business derived solely from the session ActorContext."""
    user = (
        User.objects.select_related("business")
        .filter(id=actor.user_id, business_id=actor.business_id, is_active=True)
        .first()
    )
    if user is None or user.business is None or not user.business.is_active:
        raise AuthenticationFailed("Authentication required")
    return user, user.business
