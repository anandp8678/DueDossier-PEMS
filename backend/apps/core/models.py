import uuid

from django.db import models


class UUIDModel(models.Model):
    """Abstract base: UUID primary key (no guessable ids)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class TimestampedModel(UUIDModel):
    """`recorded_at` = when the system learned it (UTC). The 'occurred' date is per-model."""

    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        abstract = True
