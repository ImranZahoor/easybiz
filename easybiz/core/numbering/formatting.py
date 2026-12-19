from __future__ import annotations

import re
from datetime import datetime

from easybiz.core.errors import DomainError

_TOKENS = {"SEQ", "YYYY", "YY", "MM", "TENANT"}
_TOKEN_RE = re.compile(r"\{([A-Z]+)\}")


def validate_format(fmt: str) -> None:
    """Reject a format with no {SEQ} token or any token outside the whitelist."""
    tokens = set(_TOKEN_RE.findall(fmt))
    if "SEQ" not in tokens:
        raise DomainError("number format must contain {SEQ}", 400)
    unknown = tokens - _TOKENS
    if unknown:
        raise DomainError(f"unknown number format token(s): {', '.join(sorted(unknown))}", 400)


def render_number(fmt: str, value: int, *, padding: int, at: datetime, tenant_code: str) -> str:
    seq = str(value).zfill(padding) if padding else str(value)
    return (
        fmt.replace("{SEQ}", seq)
        .replace("{YYYY}", f"{at.year:04d}")
        .replace("{YY}", f"{at.year % 100:02d}")
        .replace("{MM}", f"{at.month:02d}")
        .replace("{TENANT}", tenant_code)
    )
