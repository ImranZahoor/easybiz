from datetime import datetime, timezone as dt_tz

import pytest
from django.db import transaction
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.numbering import service

Y2026 = datetime(2026, 5, 1, 12, 0, tzinfo=dt_tz.utc)
Y2027 = datetime(2027, 1, 2, 12, 0, tzinfo=dt_tz.utc)


class _Rollback(Exception):
    pass


def test_fast_allocate_increments(synced, provision):
    tenant = provision(slug="fn1")
    with tenant_context(tenant):
        service.configure("f", format="F-{SEQ}", padding=3, gapless=False)
        assert service.next_number("f") == "F-001"
        assert service.next_number("f") == "F-002"


def test_fast_rollback_leaves_gap(synced, provision):
    tenant = provision(slug="fn2")
    with tenant_context(tenant):
        service.configure("g", format="{SEQ}", gapless=False)
        assert service.next_number("g") == "1"  # commits; sequence now exists
        with pytest.raises(_Rollback):
            with transaction.atomic():
                assert service.next_number("g") == "2"  # advance survives rollback
                raise _Rollback
        assert service.next_number("g") == "3"  # 2 was burned → gap, never reused


def test_fast_period_reset_is_implicit(synced, provision):
    tenant = provision(slug="fn3")
    with tenant_context(tenant):
        service.configure("y", format="{YYYY}-{SEQ}", padding=2, reset_period="yearly", gapless=False)
        assert service.next_number("y", at=Y2026) == "2026-01"
        assert service.next_number("y", at=Y2026) == "2026-02"
        assert service.next_number("y", at=Y2027) == "2027-01"  # new year → fresh sequence


def test_fast_tenant_isolation(synced, provision):
    a = provision(slug="fn4a")
    b = provision(slug="fn4b")
    for t in (a, b):
        with tenant_context(t):
            service.configure("s", format="{SEQ}", gapless=False)
            assert service.next_number("s") == "1"


def test_fast_similar_doc_types_do_not_collide(synced, provision):
    tenant = provision(slug="fn6")
    with tenant_context(tenant):
        service.configure("a-b", format="{SEQ}", gapless=False)
        service.configure("a_b", format="{SEQ}", gapless=False)
        assert service.next_number("a-b") == "1"
        assert service.next_number("a_b") == "1"  # independent sequences, not shared
        assert service.next_number("a-b") == "2"


def test_configure_rejects_unknown_reset_period(synced, provision):
    tenant = provision(slug="fn7")
    with tenant_context(tenant):
        with pytest.raises(DomainError):
            service.configure("rp", format="{SEQ}", reset_period="yeraly", gapless=False)


def test_fast_keyed_idempotency(synced, provision):
    tenant = provision(slug="fn5")
    with tenant_context(tenant):
        service.configure("k", format="K-{SEQ}", gapless=False)
        first = service.next_number("k", key="abc")
        again = service.next_number("k", key="abc")
        assert first == again == "K-1"
