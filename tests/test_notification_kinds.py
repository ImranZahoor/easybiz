import pytest

from easybiz.core.notifications.kinds import (
    KindError,
    NotificationKind,
    all_kinds,
    get_kind,
    register_kind,
)


def test_register_and_get_roundtrip():
    register_kind(NotificationKind(key="test.x", title_template="Hi {{ name }}"))
    assert get_kind("test.x").title_template == "Hi {{ name }}"


def test_duplicate_key_raises():
    register_kind(NotificationKind(key="test.dup", title_template="a"))
    with pytest.raises(KindError):
        register_kind(NotificationKind(key="test.dup", title_template="b"))


def test_unknown_kind_raises():
    with pytest.raises(KindError):
        get_kind("test.nope")


def test_core_role_changed_registered():
    assert any(k.key == "core.role_changed" for k in all_kinds())


def test_auth_kinds_registered():
    from django.template import Context, Template

    invite = get_kind("core.invite")
    assert "email" in invite.allowed_channels
    assert "U" in Template(invite.body_template).render(Context({"url": "U"}))
    assert "email" in get_kind("core.password_reset").allowed_channels
