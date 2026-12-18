from datetime import datetime, timezone as dt_tz

import pytest

from easybiz.core.errors import DomainError
from easybiz.core.numbering.formatting import render_number, validate_format

AT = datetime(2026, 3, 9, 12, 0, tzinfo=dt_tz.utc)


def test_renders_all_tokens():
    out = render_number("PAY-{YYYY}{MM}-{SEQ}-{TENANT}", 42, padding=6, at=AT, tenant_code="acme")
    assert out == "PAY-202603-000042-acme"


def test_seq_padding_zero_means_no_pad():
    assert render_number("{SEQ}", 7, padding=0, at=AT, tenant_code="x") == "7"


def test_yy_token():
    assert render_number("{YY}-{SEQ}", 1, padding=3, at=AT, tenant_code="x") == "26-001"


def test_validate_requires_seq():
    with pytest.raises(DomainError):
        validate_format("INV-{YYYY}")


def test_validate_rejects_unknown_token():
    with pytest.raises(DomainError):
        validate_format("{SEQ}-{BOGUS}")


def test_validate_accepts_whitelisted():
    validate_format("{TENANT}-{YYYY}{MM}-{SEQ}")  # no raise
