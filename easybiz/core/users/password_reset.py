from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from easybiz.core.errors import DomainError
from easybiz.core.users import refresh
from easybiz.core.users.invites import MIN_PASSWORD_LEN
from easybiz.core.users.models import Membership, PasswordResetToken, User
from easybiz.core.users.service import WeakPassword

RAW_BYTES = 32
RESET_TTL = timedelta(hours=1)
logger = logging.getLogger(__name__)


class ResetError(DomainError):
    """A reset token could not be used; surfaced generically to avoid enumeration."""

    def __init__(self, message: str = "invalid or expired reset link") -> None:
        super().__init__(message, status=400, code="reset.invalid")


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def mint_reset(user: User, ttl: timedelta = RESET_TTL) -> tuple[str, PasswordResetToken]:
    raw = secrets.token_urlsafe(RAW_BYTES)
    row = PasswordResetToken.objects.create(
        user=user, token_hash=_hash(raw), expires_at=timezone.now() + ttl
    )
    return raw, row


def accept_reset(raw_token: str, new_password: str) -> User:
    if len(new_password) < MIN_PASSWORD_LEN:
        raise WeakPassword(f"a password of at least {MIN_PASSWORD_LEN} characters is required")
    with transaction.atomic():
        row = (
            PasswordResetToken.objects.select_for_update()
            .filter(token_hash=_hash(raw_token))
            .first()
        )
        now = timezone.now()
        if row is None or row.used_at is not None or row.expires_at <= now:
            raise ResetError()
        user = row.user
        user.set_password(new_password)
        user.email_verified_at = now  # using the reset link proves email ownership
        user.save(update_fields=["password", "email_verified_at"])
        row.used_at = now
        row.save(update_fields=["used_at"])
        refresh.revoke_all(user)
    return user


def reset_url(raw_token: str, domain: str) -> str:
    return f"https://{domain}/reset-password?token={raw_token}"


def request_password_reset(email: str, tenant) -> None:
    """Mint + email a reset token for an active member of `tenant`. A no-op (and no signal) if no
    such user exists, so the endpoint can't be used to probe for accounts."""
    from easybiz.core.notifications import service as notifications

    user = User.objects.filter(email=email.lower(), is_active=True).first()
    if user is None or not Membership.objects.filter(user=user, tenant=tenant, is_active=True).exists():
        return
    raw, _ = mint_reset(user)
    primary = next((d for d in tenant.domains.all() if d.is_primary), None)
    domain = primary.domain if primary else tenant.slug
    # Enqueue asynchronously (worker sends) so the endpoint never blocks on an SMTP round-trip —
    # a per-member delay would otherwise be a user-enumeration timing oracle.
    try:
        notifications.notify([user.id], "core.password_reset", {"url": reset_url(raw, domain)})
    except Exception:
        logger.exception("password reset enqueue failed")
