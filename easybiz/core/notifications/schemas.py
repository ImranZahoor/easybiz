from __future__ import annotations

from datetime import datetime
from uuid import UUID

from ninja import Schema


class NotificationOut(Schema):
    id: UUID
    kind: str
    title: str
    body: str
    link: str
    data: dict
    created_at: datetime
    read_at: datetime | None


class NotificationPage(Schema):
    items: list[NotificationOut]
    next_cursor: str | None


class UnreadCountOut(Schema):
    count: int


class ReadAllOut(Schema):
    updated: int


class ChannelConfigIn(Schema):
    is_enabled: bool
    config: dict = {}
    secret: str | None = None


class ChannelConfigOut(Schema):
    channel: str
    is_enabled: bool
    config: dict
    secret_configured: bool


class KindOut(Schema):
    key: str
    label: str
    allowed_channels: list[str]
    default_channels: list[str]
    mandatory_channels: list[str]
    digestable: bool


class KindsCatalogOut(Schema):
    kinds: list[KindOut]
    available_channels: list[str]


class PreferenceItem(Schema):
    kind: str
    channels: list[str]
    cadence: str = "immediate"


class PreferencesOut(Schema):
    items: list[PreferenceItem]


class PreferencesIn(Schema):
    items: list[PreferenceItem]


class TemplateOut(Schema):
    kind: str
    channel: str
    subject: str
    body: str
    html_body: str
    overridden: bool


class TemplateIn(Schema):
    subject: str
    body: str
    html_body: str = ""


class TimezoneIn(Schema):
    timezone: str


class TimezoneOut(Schema):
    timezone: str


class WebhookOut(Schema):
    id: str
    url: str
    kinds: list[str]
    is_active: bool
    secret_configured: bool


class WebhookIn(Schema):
    url: str
    kinds: list[str]
    is_active: bool = True
    secret: str | None = None


class ScheduleRecipients(Schema):
    type: str
    role: str | None = None


class ScheduleOut(Schema):
    id: str
    kind: str
    recipients: ScheduleRecipients
    context: dict
    frequency: str
    hour: int
    weekday: int | None
    day: int | None
    is_active: bool
    next_run_at: str | None
    last_run_at: str | None


class ScheduleIn(Schema):
    kind: str
    recipients: ScheduleRecipients
    context: dict = {}
    frequency: str
    hour: int = 0
    weekday: int | None = None
    day: int | None = None
    is_active: bool = True
