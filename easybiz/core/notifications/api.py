from __future__ import annotations

from uuid import UUID

from django.conf import settings
from django.http import StreamingHttpResponse
from ninja import Router

from easybiz.core.api.security import authenticated, perm
from easybiz.core.notifications import commands, queries, service
from easybiz.core.notifications.schemas import (
    ChannelConfigIn,
    ChannelConfigOut,
    KindsCatalogOut,
    NotificationOut,
    NotificationPage,
    PreferencesIn,
    PreferencesOut,
    ReadAllOut,
    ScheduleIn,
    ScheduleOut,
    TemplateIn,
    TemplateOut,
    TimezoneIn,
    TimezoneOut,
    UnreadCountOut,
    WebhookIn,
    WebhookOut,
)

router = Router()


def _prefs_out(user_id) -> dict:
    return {"items": queries.get_user_preference_rows(user_id)}


@router.get("", auth=authenticated, response=NotificationPage)
def list_notifications(request, limit: int = 50, cursor: str | None = None):
    """The caller's own notifications, newest first (keyset-paginated)."""
    return queries.list_for_user(request.auth.id, limit=limit, cursor=cursor)


@router.get("/unread-count", auth=authenticated, response=UnreadCountOut)
def unread_count(request):
    return {"count": commands.unread_count(request.auth.id)}


@router.get("/stream", auth=authenticated)
def stream(request):
    """SSE stream of the caller's in-app notification signal (WSGI: one thread per open stream)."""
    response = StreamingHttpResponse(
        service.build_event_stream(
            request.auth.id,
            max_seconds=settings.EASYBIZ_NOTIF_STREAM_SECONDS,
            tick_seconds=settings.EASYBIZ_NOTIF_STREAM_TICK,
        ),
        content_type="text/event-stream",
    )
    response["Cache-Control"] = "no-cache"
    response["X-Accel-Buffering"] = "no"
    return response


@router.post("/read-all", auth=authenticated, response=ReadAllOut)
def read_all(request):
    return {"updated": commands.mark_all_read(request.auth.id)}


@router.post("/{notif_id}/read", auth=authenticated, response=NotificationOut)
def mark_read(request, notif_id: UUID):
    return commands.mark_read(request.auth.id, notif_id)


@router.get("/kinds", auth=authenticated, response=KindsCatalogOut)
def kinds_catalog(request):
    return queries.kinds_catalog()


@router.get("/preferences", auth=authenticated, response=PreferencesOut)
def get_preferences(request):
    return _prefs_out(request.auth.id)


@router.put("/preferences", auth=authenticated, response=PreferencesOut)
def put_preferences(request, data: PreferencesIn):
    commands.set_user_preferences(
        request.auth.id, [(i.kind, i.channels, i.cadence) for i in data.items]
    )
    return _prefs_out(request.auth.id)


@router.get("/channels", auth=perm("core.notification.manage"), response=list[ChannelConfigOut])
def list_channels(request):
    return queries.list_channel_configs()


@router.put("/channels/{channel}", auth=perm("core.notification.manage"), response=ChannelConfigOut)
def set_channel(request, channel: str, data: ChannelConfigIn):
    commands.set_channel_config(
        channel, is_enabled=data.is_enabled, config=data.config, secret=data.secret
    )
    return next(c for c in queries.list_channel_configs() if c["channel"] == channel)


@router.get("/templates", auth=perm("core.notification.manage"), response=list[TemplateOut])
def list_templates(request):
    return queries.template_catalog()


@router.put("/templates/{kind}/{channel}", auth=perm("core.notification.manage"), response=TemplateOut)
def set_template(request, kind: str, channel: str, data: TemplateIn):
    commands.set_template(kind, channel, data.subject, data.body, data.html_body)
    return next(
        t for t in queries.template_catalog() if t["kind"] == kind and t["channel"] == channel
    )


@router.delete("/templates/{kind}/{channel}", auth=perm("core.notification.manage"), response={204: None})
def delete_template(request, kind: str, channel: str):
    commands.delete_template(kind, channel)
    return 204, None


@router.get("/timezone", auth=perm("core.notification.manage"), response=TimezoneOut)
def get_timezone(request):
    return {"timezone": commands.get_tenant_timezone()}


@router.put("/timezone", auth=perm("core.notification.manage"), response=TimezoneOut)
def set_timezone(request, data: TimezoneIn):
    commands.set_tenant_timezone(data.timezone)
    return {"timezone": commands.get_tenant_timezone()}


def _schedule_out(schedule_id) -> dict:
    return next(s for s in queries.list_schedules() if s["id"] == str(schedule_id))


@router.get("/schedules", auth=perm("core.notification.manage"), response=list[ScheduleOut])
def list_schedules(request):
    return queries.list_schedules()


@router.post("/schedules", auth=perm("core.notification.manage"), response={201: ScheduleOut})
def create_schedule(request, data: ScheduleIn):
    row = commands.set_schedule(
        None,
        kind=data.kind,
        recipients=data.recipients.dict(),
        context=data.context,
        frequency=data.frequency,
        hour=data.hour,
        weekday=data.weekday,
        day=data.day,
        is_active=data.is_active,
    )
    return 201, _schedule_out(row.id)


@router.put("/schedules/{schedule_id}", auth=perm("core.notification.manage"), response=ScheduleOut)
def update_schedule(request, schedule_id: UUID, data: ScheduleIn):
    commands.set_schedule(
        schedule_id,
        kind=data.kind,
        recipients=data.recipients.dict(),
        context=data.context,
        frequency=data.frequency,
        hour=data.hour,
        weekday=data.weekday,
        day=data.day,
        is_active=data.is_active,
    )
    return _schedule_out(schedule_id)


@router.delete("/schedules/{schedule_id}", auth=perm("core.notification.manage"), response={204: None})
def delete_schedule(request, schedule_id: UUID):
    commands.delete_schedule(schedule_id)
    return 204, None


def _webhook_out(webhook_id) -> dict:
    return next(w for w in queries.list_webhooks() if w["id"] == str(webhook_id))


@router.get("/webhooks", auth=perm("core.notification.manage"), response=list[WebhookOut])
def list_webhooks(request):
    return queries.list_webhooks()


@router.post("/webhooks", auth=perm("core.notification.manage"), response={201: WebhookOut})
def create_webhook(request, data: WebhookIn):
    row = commands.set_webhook(
        None, url=data.url, kinds=data.kinds, is_active=data.is_active, secret=data.secret
    )
    return 201, _webhook_out(row.id)


@router.put("/webhooks/{webhook_id}", auth=perm("core.notification.manage"), response=WebhookOut)
def update_webhook(request, webhook_id: UUID, data: WebhookIn):
    commands.set_webhook(
        webhook_id, url=data.url, kinds=data.kinds, is_active=data.is_active, secret=data.secret
    )
    return _webhook_out(webhook_id)


@router.delete("/webhooks/{webhook_id}", auth=perm("core.notification.manage"), response={204: None})
def delete_webhook(request, webhook_id: UUID):
    commands.delete_webhook(webhook_id)
    return 204, None
