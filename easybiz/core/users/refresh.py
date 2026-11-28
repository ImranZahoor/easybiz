from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Min
from django.utils import timezone

from easybiz.core.errors import DomainError
from easybiz.core.users.models import RefreshToken

RAW_BYTES = 32  # 256-bit secret


class RefreshError(DomainError):
    """A refresh token could not be used (unknown / expired / wrong tenant / revoked)."""

    def __init__(self, message: str = "invalid refresh token") -> None:
        super().__init__(message, 401, "auth.token_invalid")


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _ttl() -> timedelta:
    return timedelta(seconds=settings.EASYBIZ_REFRESH_TTL_SECONDS)


def _live(user):
    return RefreshToken.objects.filter(
        user=user, revoked_at__isnull=True, expires_at__gt=timezone.now()
    )


def issue(user, tenant, *, user_agent="", ip=None, family=None) -> tuple[str, RefreshToken]:
    """Mint a new raw refresh token (returned once) and its row; new family unless given."""
    raw = secrets.token_urlsafe(RAW_BYTES)
    row = RefreshToken.objects.create(
        user=user,
        tenant=tenant,
        family=family or uuid.uuid4(),
        token_hash=_hash(raw),
        expires_at=timezone.now() + _ttl(),
        user_agent=user_agent[:400],
        ip=ip,
    )
    if family is None:  # a brand-new session (login) — keep the per-user live-family count bounded
        _enforce_session_cap(user)
    return raw, row


def _enforce_session_cap(user) -> None:
    cap = settings.EASYBIZ_MAX_SESSIONS
    families = list(
        _live(user).values("family").annotate(first=Min("created_at")).order_by("first")
    )
    for fam in families[: max(0, len(families) - cap)]:  # revoke the oldest beyond the cap
        revoke_family(fam["family"])


def _family_too_old(family, now) -> bool:
    earliest = RefreshToken.objects.filter(family=family).aggregate(m=Min("created_at"))["m"]
    cap = settings.EASYBIZ_REFRESH_ABSOLUTE_TTL_SECONDS
    return earliest is not None and (now - earliest).total_seconds() > cap


def rotate(raw, tenant, *, user_agent="", ip=None) -> tuple[str, RefreshToken]:
    """Exchange a valid token for a new one in the same family; reuse of a revoked one is theft."""
    now = timezone.now()
    with transaction.atomic():
        row = RefreshToken.objects.select_for_update().filter(token_hash=_hash(raw)).first()
        if row is None or row.tenant_id != tenant.id:
            raise RefreshError()
        too_old = _family_too_old(row.family, now)
        if row.revoked_at is None and row.expires_at > now and not too_old:
            new_raw, new_row = issue(
                row.user, tenant, user_agent=user_agent, ip=ip, family=row.family
            )
            row.revoked_at = now
            row.replaced_by = new_row.id
            row.save(update_fields=["revoked_at", "replaced_by"])
            return new_raw, new_row
        reused = row.revoked_at is not None
        family = row.family
    # revoke outside the block so the write commits (a raise inside atomic would roll it back):
    # reuse of a revoked token OR a family past its absolute cap both kill the whole family
    if reused or too_old:
        revoke_family(family)
        raise RefreshError("refresh token reuse detected" if reused else "session expired")
    raise RefreshError("refresh token expired")


def revoke_family(family) -> None:
    RefreshToken.objects.filter(family=family, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )


def revoke_all(user) -> None:
    now = timezone.now()
    RefreshToken.objects.filter(user=user, revoked_at__isnull=True).update(revoked_at=now)


def revoke_family_for_user(user, family) -> bool:
    """Revoke a family only if it has a live row owned by this user; False otherwise."""
    rows = RefreshToken.objects.filter(user=user, family=family, revoked_at__isnull=True)
    if not rows.exists():
        return False
    rows.update(revoked_at=timezone.now())
    return True


def active_sessions(user) -> list[RefreshToken]:
    """The newest live (non-revoked, non-expired) row per family for the user, newest first."""
    seen: set = set()
    out: list[RefreshToken] = []
    for row in _live(user).order_by("-created_at"):
        if row.family not in seen:
            seen.add(row.family)
            out.append(row)
    return out


def family_of(raw) -> uuid.UUID | None:
    """The family a raw token belongs to (for 'current session' marking), or None."""
    row = RefreshToken.objects.filter(token_hash=_hash(raw)).first()
    return row.family if row is not None else None
