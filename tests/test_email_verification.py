from datetime import timedelta

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.notifications.kinds import get_kind
from easybiz.core.users import email_verification as ev
from easybiz.core.users.email_verification import VerificationError
from easybiz.core.users.models import EmailVerificationToken, User


def test_mint_stores_only_hash(synced, db_tenant):
    with tenant_context(db_tenant):
        u = User.objects.create_user(email="v1@x.test")
        raw, row = ev.mint_verification(u)
        assert raw not in row.token_hash and len(row.token_hash) == 64


def test_accept_sets_verified_and_single_use(synced, db_tenant):
    with tenant_context(db_tenant):
        u = User.objects.create_user(email="v2@x.test")
        raw, _ = ev.mint_verification(u)
        ev.accept_verification(raw)
        u.refresh_from_db()
        assert u.email_verified_at is not None
        with pytest.raises(VerificationError):
            ev.accept_verification(raw)


def test_expired_and_garbage_rejected(synced, db_tenant):
    with tenant_context(db_tenant):
        u = User.objects.create_user(email="v3@x.test")
        raw, _ = ev.mint_verification(u, ttl=timedelta(seconds=-1))
        with pytest.raises(VerificationError):
            ev.accept_verification(raw)
        with pytest.raises(VerificationError):
            ev.accept_verification("garbage")


def test_verify_kind_registered():
    assert "email" in get_kind("core.email_verify").allowed_channels
