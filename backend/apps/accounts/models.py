from __future__ import annotations

from typing import Any, ClassVar

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from apps.businesses.models import Business
from apps.core.domain.errors import ValidationFailed
from apps.core.domain.identifiers import normalize_email
from apps.core.models import TimestampedModel, UUIDModel


class UserRole(models.TextChoices):
    OWNER = "owner", "Owner"


class UserManager(BaseUserManager["User"]):
    """Email-based user manager enforcing business association and password rules."""

    def create_user(
        self,
        email: str,
        password: str | None = None,
        *,
        business: Business | None = None,
        role: str = UserRole.OWNER,
        **extra_fields: Any,
    ) -> User:
        if business is None:
            raise ValidationFailed("User must belong to a business")
        if not password:
            raise ValidationFailed(
                "Password is required",
                details={"fields": {"password": "Password is required"}},
            )
        clean_email = normalize_email(email)
        user = self.model(
            email=clean_email,
            business=business,
            role=role,
            **extra_fields,
        )
        try:
            validate_password(password, user=user)
        except DjangoValidationError as exc:
            msg = " ".join(exc.messages)
            raise ValidationFailed(msg, details={"fields": {"password": msg}}) from exc
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        email: str,
        password: str | None = None,
        **extra_fields: Any,
    ) -> User:
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        if not password:
            raise ValueError("Superuser must have a password")
        clean_email = normalize_email(email)
        user = self.model(email=clean_email, business=None, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user


class User(AbstractBaseUser, PermissionsMixin, TimestampedModel):
    """Email-authenticated user linked to a single business (one owner per business for now)."""

    email = models.EmailField(max_length=254, unique=True)
    business = models.ForeignKey(
        Business,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="users",
    )
    role = models.CharField(max_length=16, choices=UserRole.choices, default=UserRole.OWNER)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = []

    objects: ClassVar[UserManager] = UserManager()

    class Meta:
        constraints = [
            models.UniqueConstraint(Lower("email"), name="uq_user_email_ci"),
            models.UniqueConstraint(
                fields=["business"],
                condition=Q(role="owner") & Q(business__isnull=False),
                name="uq_one_owner_per_business",
            ),
            models.CheckConstraint(
                condition=Q(is_superuser=True) | Q(business__isnull=False),
                name="ck_user_requires_business",
            ),
        ]

    def __str__(self) -> str:
        return self.email


class LoginThrottle(UUIDModel):
    """PostgreSQL-backed failed-login and lockout state (shared across all app workers)."""

    email = models.EmailField(max_length=254, unique=True)
    failed_attempts = models.PositiveIntegerField(default=0)
    first_failed_at = models.DateTimeField(null=True, blank=True)
    last_failed_at = models.DateTimeField(null=True, blank=True)
    locked_until = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"{self.email} (attempts={self.failed_attempts})"
