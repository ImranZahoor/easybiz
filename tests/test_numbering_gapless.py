from datetime import datetime, timezone as dt_tz

import pytest
from django.db import transaction
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.numbering import service
from easybiz.core.numbering.models import NumberSequence

Y2026 = datetime(2026, 5, 1, 12, 0, tzinfo=dt_tz.utc)
Y2027 = datetime(2027, 1, 2, 12, 0, tzinfo=dt_tz.utc)


class _Rollback(Exception):
    pass


def test_configure_and_allocate_increments(synced, provision):
    tenant = provision(slug="num1")
    with tenant_context(tenant):
        service.configure("inv", format="INV-{SEQ}", padding=4, gapless=True)
        with transaction.atomic():
            assert service.next_number("inv") == "INV-0001"
        with transaction.atomic():
            assert service.next_number("inv") == "INV-0002"


def test_register_defaults_creates_missing_only(synced, provision):
    tenant = provision(slug="num2")
    with tenant_context(tenant):
        service.register_defaults([{"doc_type": "d", "format": "A-{SEQ}", "gapless": True}])
        service.register_defaults([{"doc_type": "d", "format": "B-{SEQ}", "gapless": True}])
        assert NumberSequence.objects.get(doc_type="d").format == "A-{SEQ}"


def test_configure_rejects_bad_format(synced, provision):
    tenant = provision(slug="num3")
    with tenant_context(tenant):
        with pytest.raises(DomainError):
            service.configure("x", format="NO-SEQ-{YYYY}", gapless=True)


def test_configure_rejects_downgrade_of_used_gapless(synced, provision):
    tenant = provision(slug="num4")
    with tenant_context(tenant):
        service.configure("p", format="P-{SEQ}", gapless=True)
        with transaction.atomic():
            service.next_number("p")
        with pytest.raises(DomainError):
            service.configure("p", gapless=False)


def test_gapless_rollback_reclaims_number(synced, provision):
    tenant = provision(slug="num5")
    with tenant_context(tenant):
        service.configure("r", format="{SEQ}", padding=3, gapless=True)
        with pytest.raises(_Rollback):
            with transaction.atomic():
                n1 = service.next_number("r")
                assert n1 == "001"
                raise _Rollback
        with transaction.atomic():
            assert service.next_number("r") == "001"  # reclaimed, no gap


def test_forward_only_period_reset(synced, provision):
    tenant = provision(slug="num6")
    with tenant_context(tenant):
        service.configure("y", format="{YYYY}-{SEQ}", padding=2, reset_period="yearly", gapless=True)
        with transaction.atomic():
            assert service.next_number("y", at=Y2026) == "2026-01"
        with transaction.atomic():
            assert service.next_number("y", at=Y2027) == "2027-01"  # reset on later year
        with transaction.atomic():
            # a backdated at must NOT rewind the live counter
            assert service.next_number("y", at=Y2026) == "2026-02"


def test_keyed_idempotency_returns_same_number(synced, provision):
    tenant = provision(slug="num7")
    with tenant_context(tenant):
        service.configure("k", format="K-{SEQ}", padding=2, gapless=True)
        with transaction.atomic():
            first = service.next_number("k", key="abc")
        with transaction.atomic():
            again = service.next_number("k", key="abc")
        assert first == again == "K-01"
        with transaction.atomic():
            assert service.next_number("k") == "K-02"  # unkeyed advances past it


def test_keyed_idempotency_across_rollback(synced, provision):
    tenant = provision(slug="num8")
    with tenant_context(tenant):
        service.configure("k2", format="{SEQ}", padding=2, gapless=True)
        with pytest.raises(_Rollback):
            with transaction.atomic():
                n1 = service.next_number("k2", key="z")
                raise _Rollback
        with transaction.atomic():
            n2 = service.next_number("k2", key="z")
        assert n1 == n2 == "01"


def test_tenant_isolation(synced, provision):
    a = provision(slug="num9a")
    b = provision(slug="num9b")
    for t in (a, b):
        with tenant_context(t):
            service.configure("shared", format="{SEQ}", padding=2, gapless=True)
            with transaction.atomic():
                assert service.next_number("shared") == "01"  # each starts fresh


def test_gapless_requires_transaction(synced, provision):
    tenant = provision(slug="num10")
    with tenant_context(tenant):
        service.configure("g", format="{SEQ}", gapless=True)
        with pytest.raises(DomainError):
            service.next_number("g")  # no surrounding atomic block
