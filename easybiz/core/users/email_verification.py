from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from easybiz.core.errors import DomainError
from easybiz.core.users.models import EmailVerificationToken, User

RAW_BYTES = 32
VERIFY_TTL = timedelta(days=3)
logger = logging.getLogger(__name__)


class VerificationError(DomainError):
    """An email-verification token could not be used; generic to avoid enumeration."""

    def __init__(self, message: str = "invalid or expired verification link") -> None:
        super().__init__(message, status=400, code="verify.invalid")


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def mint_verification(user: User, ttl: timedelta = VERIFY_TTL) -> tuple[str, EmailVerificationToken]:
    raw = secrets.token_urlsafe(RAW_BYTES)
    row = EmailVerificationToken.objects.create(
        user=user, token_hash=_hash(raw), expires_at=timezone.now() + ttl
    )
    return raw, row


def accept_verification(raw_token: str) -> User:
    with transaction.atomic():
        row = (
            EmailVerificationToken.objects.select_for_update()
            .filter(token_hash=_hash(raw_token))
            .first()
        )
        now = timezone.now()
        if row is None or row.used_at is not None or row.expires_at <= now:
            raise VerificationError()
        user = row.user
        user.email_verified_at = now
        user.save(update_fields=["email_verified_at"])
        row.used_at = now
        row.save(update_fields=["used_at"])
    return user


def verify_url(raw_token: str, domain: str) -> str:
    return f"https://{domain}/verify-email?token={raw_token}"


def request_verification(user: User, tenant) -> None:
    from easybiz.core.notifications import service as notifications

    raw, _ = mint_verification(user)
    primary = next((d for d in tenant.domains.all() if d.is_primary), None)
    domain = primary.domain if primary else tenant.slug
    try:
        notifications.send_tenant(user.email, "core.email_verify", {"url": verify_url(raw, domain)})
    except Exception:
        logger.exception("verification email failed")
