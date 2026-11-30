import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-for-use")
from .base import *  # noqa: E402,F401,F403

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
LOGGING["root"]["level"] = "WARNING"  # type: ignore[index]  # noqa: F405
