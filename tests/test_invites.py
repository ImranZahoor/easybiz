import hashlib
from datetime import timedelta

import pytest
from django.utils import timezone

from easybiz.core.users.invites import (
    InviteError,
    accept_invite,
    invite_url,
    mint_invite,
)
from easybiz.core.users.models import InviteToken, User
from easybiz.core.users.service import WeakPassword


def _user(email="invitee@acme.test"):
    return User.objects.create_user(email=email)


def test_mint_stores_only_the_hash():
    user = _user()
    raw, row = mint_invite(user)
    assert raw
    assert row.token_hash != raw
    assert row.token_hash == hashlib.sha256(raw.encode()).hexdigest()
    assert row.expires_at > timezone.now()
    assert row.used_at is None
    assert not InviteToken.objects.filter(token_hash=raw).exists()  # raw never persisted


def test_accept_sets_password_and_marks_used():
    user = _user("accept@acme.test")
    raw, row = mint_invite(user)
    returned = accept_invite(raw, "longenoughpw")
    assert returned == user
    returned.refresh_from_db()
    assert returned.check_password("longenoughpw")
    row.refresh_from_db()
    assert row.used_at is not None


def test_second_accept_is_rejected():
    user = _user("single@acme.test")
    raw, _ = mint_invite(user)
    accept_invite(raw, "longenoughpw")
    with pytest.raises(InviteError):
        accept_invite(raw, "anotherlongpw")


def test_expired_token_is_rejected():
    user = _user("expired@acme.test")
    raw, _ = mint_invite(user, ttl=timedelta(seconds=-1))
    with pytest.raises(InviteError):
        accept_invite(raw, "longenoughpw")


def test_weak_password_is_rejected():
    user = _user("weak@acme.test")
    raw, _ = mint_invite(user)
    with pytest.raises(WeakPassword):
        accept_invite(raw, "short")


def test_unknown_token_is_rejected_without_mutation():
    user = _user("unknown@acme.test")
    user.set_password("originalpassword")
    user.save(update_fields=["password"])
    with pytest.raises(InviteError):
        accept_invite("garbage-token", "longenoughpw")
    user.refresh_from_db()
    assert user.check_password("originalpassword")


def test_invite_url_carries_raw_token():
    assert invite_url("abc123", "acme.localhost") == (
        "https://acme.localhost/accept-invite?token=abc123"
    )


def test_accept_invite_verifies_email(synced, db_tenant):
    from django_tenants.utils import tenant_context

    with tenant_context(db_tenant):
        user = _user("verify@acme.test")
        raw, _ = mint_invite(user)
        accept_invite(raw, "a-strong-password")
        user.refresh_from_db()
        assert user.email_verified_at is not None
