from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from easybiz.core.errors import DomainError
from easybiz.core.users.models import InviteToken, User
from easybiz.core.users.service import WeakPassword

RAW_BYTES = 32  # 256-bit secret
DEFAULT_TTL = timedelta(days=7)
MIN_PASSWORD_LEN = 10


class InviteError(DomainError):
    """An invite token could not be used; surfaced generically to avoid enumeration."""

    def __init__(self, message: str = "invalid or expired invite") -> None:
        super().__init__(message, status=400, code="invite.invalid")


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def mint_invite(user: User, ttl: timedelta = DEFAULT_TTL) -> tuple[str, InviteToken]:
    """Mint a raw invite token (returned once) and its row; only the hash is stored."""
    raw = secrets.token_urlsafe(RAW_BYTES)
    row = InviteToken.objects.create(
        user=user,
        token_hash=_hash(raw),
        expires_at=timezone.now() + ttl,
    )
    return raw, row


def accept_invite(raw_token: str, new_password: str) -> User:
    """Atomically redeem a live invite, set the user's password, and mark it used."""
    if len(new_password) < MIN_PASSWORD_LEN:
        raise WeakPassword("a password of at least 10 characters is required")
    now = timezone.now()
    with transaction.atomic():
        row = (
            InviteToken.objects.select_for_update()
            .filter(token_hash=_hash(raw_token))
            .first()
        )
        if row is None or row.used_at is not None or row.expires_at <= now:
            raise InviteError()  # generic: do not reveal unknown vs used vs expired
        user = row.user
        user.set_password(new_password)
        user.email_verified_at = now  # accepting the invite proves email ownership
        user.save(update_fields=["password", "email_verified_at"])
        row.used_at = now
        row.save(update_fields=["used_at"])
        return user


def invite_url(raw_token: str, domain: str) -> str:
    """The owner's set-password URL carrying the raw invite token."""
    return f"https://{domain}/accept-invite?token={raw_token}"
