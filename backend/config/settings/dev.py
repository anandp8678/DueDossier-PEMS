import os
from pathlib import Path

from . import env

env.load_dotenv_if_present(Path(__file__).resolve().parent.parent.parent.parent / ".env")
os.environ.setdefault("DJANGO_SECRET_KEY", "dev-only-insecure-local-key")

from .base import *  # noqa: E402,F401,F403
from .base import CSRF_TRUSTED_ORIGINS  # noqa: E402

DEBUG = True
CSRF_TRUSTED_ORIGINS = list(
    dict.fromkeys(
        [
            *CSRF_TRUSTED_ORIGINS,
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:8000",
            "http://127.0.0.1:8000",
        ]
    )
)
