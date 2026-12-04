from pathlib import Path

from . import env

BASE_DIR = Path(__file__).resolve().parent.parent.parent
REPO_DIR = BASE_DIR.parent

DEBUG = False
SECRET_KEY = env.get_str("DJANGO_SECRET_KEY")
ALLOWED_HOSTS = env.get_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env.get_list("DJANGO_CSRF_TRUSTED_ORIGINS")

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.staticfiles",
    "ninja",
    "apps.core",
    "apps.businesses",
    "apps.accounts",
    "apps.parties",
    "apps.commerce",
    "apps.receivables",
    "apps.evidence",
    "apps.communications",
]

MIDDLEWARE = [
    "apps.core.middleware.RequestIdMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.core.middleware.SecurityHeadersMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
TEMPLATES: list[dict[str, object]] = []

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env.get_str("POSTGRES_DB", "duedossier"),
        "USER": env.get_str("POSTGRES_USER", "duedossier"),
        "PASSWORD": env.get_str("POSTGRES_PASSWORD", ""),
        "HOST": env.get_str("POSTGRES_HOST", "localhost"),
        "PORT": env.get_str("POSTGRES_PORT", "5432"),
        "CONN_MAX_AGE": 60,
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"
AUTHENTICATION_BACKENDS = ["apps.accounts.auth.SessionUserBackend"]
AUTH_MAX_FAILED_ATTEMPTS = 5
AUTH_FAILURE_WINDOW_MINUTES = 15
AUTH_LOCKOUT_MINUTES = 15

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 10},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Storage / time
TIME_ZONE = "UTC"  # store UTC; display Asia/Kolkata (apps.core.domain.dates)
USE_TZ = True
LANGUAGE_CODE = "en-in"
USE_I18N = True

# Frontend (built SPA served by Django; no Node in production)
FRONTEND_DIST = Path(env.get_str("FRONTEND_DIST", str(REPO_DIR / "frontend" / "dist")))
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
if FRONTEND_DIST.is_dir():
    WHITENOISE_ROOT = FRONTEND_DIST
    WHITENOISE_INDEX_FILE = False  # SPA index served by our view (adds headers)

# Private evidence storage (used from Stage 5); never under a public path.
PRIVATE_STORAGE_ROOT = Path(env.get_str("PRIVATE_STORAGE_ROOT", str(BASE_DIR / "var" / "private")))
EVIDENCE_MAX_UPLOAD_BYTES = 25 * 1024 * 1024

# Sessions / CSRF
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 60 * 60 * 12

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",  # verify-only fallback
]

LOG_LEVEL = env.get_str("LOG_LEVEL", "INFO")
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"request_id": {"()": "apps.core.logging.RequestIdFilter"}},
    "formatters": {"json": {"()": "apps.core.logging.JsonFormatter"}},
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "json",
            "filters": ["request_id"],
        }
    },
    "root": {"handlers": ["console"], "level": LOG_LEVEL},
}
