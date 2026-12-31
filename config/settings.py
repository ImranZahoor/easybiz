import os
import sys
from pathlib import Path

from dotenv import load_dotenv

from easybiz.core.kernel.discovery import discover_module_packages

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

RUNNING_PYTEST = "pytest" in sys.modules or "PYTEST_CURRENT_TEST" in os.environ

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-insecure-change-me-00000000000000000000")
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", ".localhost,127.0.0.1").split(",")

if not DEBUG and SECRET_KEY.startswith("dev-insecure"):
    raise RuntimeError("DJANGO_SECRET_KEY must be set in production")

EASYBIZ_CORE_VERSION = os.environ.get("EASYBIZ_CORE_VERSION", "1.0.0")

EASYBIZ_MODULE_PACKAGES = discover_module_packages(
    [
        p
        for p in os.environ.get(
            "EASYBIZ_MODULES",
            "easybiz.modules.timesheets,easybiz.modules.demo,easybiz.modules.hr,easybiz.modules.payroll,easybiz.modules.attendance,easybiz.modules.piecework,easybiz.modules.production,easybiz.modules.accounting",
        ).split(",")
        if p
    ]
)

SHARED_APPS = [
    "django_tenants",
    "easybiz.core.kernel",
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "easybiz.core.tenancy",
    "easybiz.core.users",
    "easybiz.core.catalog",
    "ninja",
    "corsheaders",
]
TENANT_APPS = [
    "easybiz.core.iam",
    "easybiz.core.audit",
    "easybiz.core.events",
    "easybiz.core.idempotency",
    "easybiz.core.settings",
    "easybiz.core.org",
    "easybiz.core.parties",
    "easybiz.core.items",
    "easybiz.core.jobs",
    "easybiz.core.files",
    "easybiz.core.notifications",
    "easybiz.core.reporting",
    "easybiz.core.numbering",
    "easybiz.core.workflow",
    *EASYBIZ_MODULE_PACKAGES,
]
INSTALLED_APPS = list(SHARED_APPS) + [a for a in TENANT_APPS if a not in SHARED_APPS]

MIDDLEWARE = [
    "easybiz.core.api.middleware.RequestIDMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django_tenants.middleware.main.TenantMainMiddleware",
    "easybiz.core.kernel.middleware.TenantStatusMiddleware",
    "easybiz.core.kernel.middleware.ModuleGateMiddleware",
    "easybiz.core.idempotency.middleware.IdempotencyMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
PUBLIC_SCHEMA_URLCONF = "config.urls_public"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "DIRS": [],
        "OPTIONS": {"context_processors": ["django.template.context_processors.request"]},
    }
]

DATABASES = {
    "default": {
        "ENGINE": "django_tenants.postgresql_backend",
        "NAME": "easybiz_test" if RUNNING_PYTEST else os.environ.get("EASYBIZ_DB_NAME", "easybiz"),
        "USER": os.environ.get("EASYBIZ_DB_USER", "postgres"),
        "PASSWORD": os.environ.get("EASYBIZ_DB_PASSWORD", "postgres"),
        "HOST": os.environ.get("EASYBIZ_DB_HOST", "localhost"),
        "PORT": os.environ.get("EASYBIZ_DB_PORT", "5432"),
    }
}

TENANT_MODEL = "tenancy.Tenant"
TENANT_DOMAIN_MODEL = "tenancy.Domain"
TENANT_SYNC_ROUTER = "easybiz.core.kernel.routers.ModuleAwareTenantSyncRouter"
TENANT_BASE_MIGRATE_COMMAND = "easybiz.core.kernel.migrate.Command"
DATABASE_ROUTERS = ("easybiz.core.kernel.routers.ModuleAwareTenantSyncRouter",)

AUTH_USER_MODEL = "users.User"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.PBKDF2PasswordHasher"]

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Pluggable file storage (F10). The `files` store's backend is a configuration choice — MinIO/S3 in
# dev/prod, swappable to Azure/GCS by env with no code change; tests override it to a tmp
# FileSystemStorage. All byte access goes through core.files.service._storage_for_current_tenant().
# OPTIONS are backend-shaped: S3 backends get the bucket/endpoint block, FileSystemStorage gets a
# local location, so flipping EASYBIZ_FILES_BACKEND alone is enough.
EASYBIZ_FILES_BACKEND = os.environ.get("EASYBIZ_FILES_BACKEND", "storages.backends.s3.S3Storage")
if EASYBIZ_FILES_BACKEND == "django.core.files.storage.FileSystemStorage":
    _files_options = {"location": str(BASE_DIR / "media" / "files")}
else:
    _files_options = {
        "bucket_name": os.environ.get("EASYBIZ_FILES_BUCKET", "easybiz-files"),
        "endpoint_url": os.environ.get("EASYBIZ_FILES_ENDPOINT", "http://127.0.0.1:9000"),
        "access_key": os.environ.get("EASYBIZ_FILES_ACCESS_KEY", "minioadmin"),
        "secret_key": os.environ.get("EASYBIZ_FILES_SECRET_KEY", "minioadmin"),
        "region_name": os.environ.get("EASYBIZ_FILES_REGION", "us-east-1"),
        "addressing_style": "path",
    }
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    "files": {"BACKEND": EASYBIZ_FILES_BACKEND, "OPTIONS": _files_options},
}
EASYBIZ_FILES_MAX_BYTES = int(os.environ.get("EASYBIZ_FILES_MAX_BYTES", str(25 * 1024 * 1024)))
EASYBIZ_FILES_MIME_ALLOW = [m for m in os.environ.get("EASYBIZ_FILES_MIME_ALLOW", "").split(",") if m]

# Fernet key for encrypting per-tenant channel secrets (F9). Generate via
# `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
# Empty ⇒ channels needing a secret are treated as unconfigured (never fail-open).
EASYBIZ_SECRET_KEY = os.environ.get("EASYBIZ_SECRET_KEY", "")

# Platform-owned email config (ours) — used ONLY for platform-scoped/bootstrap sends
# (operator invites, first tenant-owner invite). Tenant-internal mail uses per-tenant config.
EASYBIZ_PLATFORM_EMAIL = {
    "host": os.environ.get("EASYBIZ_EMAIL_HOST", ""),
    "port": int(os.environ.get("EASYBIZ_EMAIL_PORT", "587")),
    "username": os.environ.get("EASYBIZ_EMAIL_USER", ""),
    "password": os.environ.get("EASYBIZ_EMAIL_PASSWORD", ""),
    "use_tls": os.environ.get("EASYBIZ_EMAIL_USE_TLS", "true").lower() == "true",
    "from_addr": os.environ.get("EASYBIZ_EMAIL_FROM", "no-reply@easybiz.local"),
}
EASYBIZ_NOTIF_MAX_ATTEMPTS = int(os.environ.get("EASYBIZ_NOTIF_MAX_ATTEMPTS", "5"))
# SSE notification stream: max lifetime (well under the JWT TTL) and poll tick, both seconds.
EASYBIZ_NOTIF_STREAM_SECONDS = int(os.environ.get("EASYBIZ_NOTIF_STREAM_SECONDS", "25"))
EASYBIZ_NOTIF_STREAM_TICK = float(os.environ.get("EASYBIZ_NOTIF_STREAM_TICK", "3"))
# Bounded SMTP socket timeout (seconds) — a tenant-supplied host must not hang a send forever.
EASYBIZ_EMAIL_TIMEOUT = int(os.environ.get("EASYBIZ_EMAIL_TIMEOUT", "10"))

# Needed so the httpOnly refresh cookie rides cross-origin XHR. django-cors-headers echoes the
# matched origin (never "*") when credentials are on; in production only explicit
# CORS_ALLOWED_ORIGINS match — the localhost regex below is DEBUG-only.
CORS_ALLOW_CREDENTIALS = True
CORS_EXPOSE_HEADERS = ["X-Request-ID"]  # let cross-origin JS read the request id for tracing
CORS_ALLOWED_ORIGINS = [o for o in os.environ.get("EASYBIZ_CORS_ORIGINS", "").split(",") if o]
if DEBUG:
    CORS_ALLOWED_ORIGIN_REGEXES = [
        r"^http://(.+\.)?localhost(:\d+)?$",
        r"^http://127\.0\.0\.1(:\d+)?$",
    ]

EASYBIZ_JWT_TTL_SECONDS = int(os.environ.get("EASYBIZ_JWT_TTL_SECONDS", "900"))
EASYBIZ_REFRESH_TTL_SECONDS = int(os.environ.get("EASYBIZ_REFRESH_TTL_SECONDS", "1209600"))  # 14d
# absolute cap on a refresh family regardless of rotation — forces periodic re-authentication
EASYBIZ_REFRESH_ABSOLUTE_TTL_SECONDS = int(
    os.environ.get("EASYBIZ_REFRESH_ABSOLUTE_TTL_SECONDS", "2592000")  # 30d
)
EASYBIZ_MAX_SESSIONS = int(os.environ.get("EASYBIZ_MAX_SESSIONS", "10"))  # live families per user
EASYBIZ_PLATFORM_JWT_TTL_SECONDS = int(os.environ.get("EASYBIZ_PLATFORM_JWT_TTL_SECONDS", "1800"))
EASYBIZ_PLATFORM_LOGIN_RATE = os.environ.get("EASYBIZ_PLATFORM_LOGIN_RATE", "10/m")
# Host operators log into (the platform app, not a tenant domain); carries their invite links.
EASYBIZ_PLATFORM_HOST = os.environ.get("EASYBIZ_PLATFORM_HOST", "app.easybiz.com")
EASYBIZ_ACCEPT_INVITE_RATE = os.environ.get("EASYBIZ_ACCEPT_INVITE_RATE", "10/m")
EASYBIZ_CHANGE_PASSWORD_RATE = os.environ.get("EASYBIZ_CHANGE_PASSWORD_RATE", "5/m")
EASYBIZ_PASSWORD_RESET_RATE = os.environ.get("EASYBIZ_PASSWORD_RESET_RATE", "5/m")
EASYBIZ_EMAIL_VERIFY_RATE = os.environ.get("EASYBIZ_EMAIL_VERIFY_RATE", "5/m")
EASYBIZ_EMAIL_RESEND_RATE = os.environ.get("EASYBIZ_EMAIL_RESEND_RATE", "5/m")
EASYBIZ_EVENT_MAX_ATTEMPTS = 5

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
