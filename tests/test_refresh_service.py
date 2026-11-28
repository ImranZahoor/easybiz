from datetime import timedelta

from django.test import override_settings
from django.utils import timezone

from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import refresh
from easybiz.core.users.models import RefreshToken
from easybiz.core.users.service import create_user


def _user_and_tenant(provision, slug):
    provision(slug=slug, modules=())
    t = Tenant.objects.get(slug=slug)
    u = create_user(f"u@{slug}.test", t, password="change-me-now")
    return u, t


def test_issue_then_rotate_revokes_old(synced, provision):
    u, t = _user_and_tenant(provision, "rt1")
    raw, row = refresh.issue(u, t)
    new_raw, new_row = refresh.rotate(raw, t)
    assert new_raw != raw and new_row.family == row.family
    row.refresh_from_db()
    assert row.revoked_at is not None and str(row.replaced_by) == str(new_row.id)


def test_replaying_revoked_token_revokes_family(synced, provision):
    u, t = _user_and_tenant(provision, "rt2")
    raw, row = refresh.issue(u, t)
    new_raw, _ = refresh.rotate(raw, t)  # old `raw` now revoked
    try:
        refresh.rotate(raw, t)  # reuse the revoked token → theft
        raise AssertionError("expected RefreshError")
    except refresh.RefreshError:
        pass
    # the whole family is now revoked — even the current (new) token no longer works
    try:
        refresh.rotate(new_raw, t)
        raise AssertionError("expected RefreshError")
    except refresh.RefreshError:
        pass
    assert RefreshToken.objects.filter(family=row.family, revoked_at__isnull=True).count() == 0


def test_cross_tenant_token_rejected(synced, provision):
    u, t1 = _user_and_tenant(provision, "rt3")
    provision(slug="rt3b", modules=())
    t2 = Tenant.objects.get(slug="rt3b")
    raw, _ = refresh.issue(u, t1)
    try:
        refresh.rotate(raw, t2)  # A's token presented to B
        raise AssertionError("expected RefreshError")
    except refresh.RefreshError:
        pass


def test_expired_token_rejected(synced, provision):
    u, t = _user_and_tenant(provision, "rt4")
    raw, row = refresh.issue(u, t)
    RefreshToken.objects.filter(id=row.id).update(expires_at=timezone.now() - timedelta(minutes=1))
    try:
        refresh.rotate(raw, t)
        raise AssertionError("expected RefreshError")
    except refresh.RefreshError:
        pass


def test_active_sessions_and_revoke(synced, provision):
    u, t = _user_and_tenant(provision, "rt5")
    refresh.issue(u, t)
    _, row2 = refresh.issue(u, t)  # a second family
    assert len(refresh.active_sessions(u)) == 2
    assert refresh.revoke_family_for_user(u, row2.family) is True
    assert len(refresh.active_sessions(u)) == 1


def test_family_past_absolute_cap_is_rejected(synced, provision):
    u, t = _user_and_tenant(provision, "rt6")
    raw, row = refresh.issue(u, t)
    # age the whole family past the 30-day absolute cap (bypasses auto_now_add via .update)
    RefreshToken.objects.filter(family=row.family).update(
        created_at=timezone.now() - timedelta(days=31)
    )
    try:
        refresh.rotate(raw, t)  # token itself not expired, but the family is too old
        raise AssertionError("expected RefreshError")
    except refresh.RefreshError:
        pass


@override_settings(EASYBIZ_MAX_SESSIONS=3)
def test_per_user_session_cap_evicts_oldest(synced, provision):
    u, t = _user_and_tenant(provision, "rt7")
    for _ in range(5):  # five logins, cap of three
        refresh.issue(u, t)
    assert len(refresh.active_sessions(u)) == 3
