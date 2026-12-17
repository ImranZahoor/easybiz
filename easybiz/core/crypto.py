from __future__ import annotations

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings

from easybiz.core.errors import DomainError


class CryptoUnavailable(DomainError):
    """Secret storage is not configured (no EASYBIZ_SECRET_KEY) — maps to HTTP 400."""

    def __init__(self) -> None:
        super().__init__("secret storage is not configured", 400)


def _fernet() -> Fernet | None:
    key = getattr(settings, "EASYBIZ_SECRET_KEY", "") or ""
    if not key:
        return None
    try:
        return Fernet(key.encode())
    except (ValueError, TypeError):
        # A malformed key is a misconfiguration — treat it as "not configured" (fail closed).
        return None


def is_configured() -> bool:
    return _fernet() is not None


def encrypt(plaintext: str) -> str:
    fernet = _fernet()
    if fernet is None:
        raise CryptoUnavailable()
    return fernet.encrypt(plaintext.encode()).decode()


def decrypt(token: str) -> str | None:
    fernet = _fernet()
    if fernet is None:
        return None
    try:
        return fernet.decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None
