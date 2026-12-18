from __future__ import annotations

from dataclasses import dataclass

from easybiz.core.errors import DomainError


class KindError(DomainError):
    """An unknown or duplicate notification kind (maps to HTTP 400)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, 400)


@dataclass(frozen=True)
class NotificationKind:
    key: str
    title_template: str
    label: str = ""
    body_template: str = ""
    allowed_channels: frozenset[str] = frozenset({"in_app"})
    default_channels: frozenset[str] = frozenset({"in_app"})
    mandatory_channels: frozenset[str] = frozenset()
    digestable: bool = False


_kinds: dict[str, NotificationKind] = {}


def register_kind(kind: NotificationKind) -> None:
    if kind.key in _kinds:
        raise KindError(f"notification kind {kind.key!r} already registered")
    _kinds[kind.key] = kind


def get_kind(key: str) -> NotificationKind:
    try:
        return _kinds[key]
    except KeyError:
        raise KindError(f"unknown notification kind {key!r}")


def all_kinds() -> list[NotificationKind]:
    return list(_kinds.values())


register_kind(
    NotificationKind(
        key="core.role_changed",
        title_template="Your access was updated",
        label="Access changes",
        body_template="Your roles or their permissions changed.",
        digestable=True,
    )
)

_EMAIL = frozenset({"email"})

register_kind(
    NotificationKind(
        key="core.invite",
        title_template="You've been invited to {{ target }}",
        label="Invitation",
        body_template="Set your password: {{ url }}",
        allowed_channels=_EMAIL,
        default_channels=_EMAIL,
        mandatory_channels=_EMAIL,
    )
)

register_kind(
    NotificationKind(
        key="core.email_verify",
        title_template="Verify your email",
        label="Email verification",
        body_template="Confirm your email: {{ url }}",
        allowed_channels=_EMAIL,
        default_channels=_EMAIL,
        mandatory_channels=_EMAIL,
    )
)

register_kind(
    NotificationKind(
        key="core.password_reset",
        title_template="Reset your password",
        label="Password reset",
        body_template="Reset it here (expires in 1 hour): {{ url }}",
        allowed_channels=_EMAIL,
        default_channels=_EMAIL,
        mandatory_channels=_EMAIL,
    )
)
