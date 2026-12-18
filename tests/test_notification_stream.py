from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.notifications.service import build_event_stream, notify
from easybiz.core.users import service as users


def test_initial_event_has_unread_count(synced, provision):
    tenant = provision(slug="ss1")
    with tenant_context(tenant):
        u = users.create_user("a@ss1.test", tenant, password="change-me-now")
        notify([u.id], "core.role_changed", {"role": "X"})
        gen = build_event_stream(u.id, max_seconds=0, tick_seconds=0)
        first = next(gen)
        assert first.startswith("data:") and '"unread_count": 1' in first
        assert list(gen) == []  # max_seconds=0 → stops after the initial event


def test_emits_data_on_change_else_ping(synced, provision):
    tenant = provision(slug="ss3")
    with tenant_context(tenant):
        u = users.create_user("a@ss3.test", tenant, password="change-me-now")
        ticks = {"n": 0}

        def sleeper(_):
            ticks["n"] += 1
            if ticks["n"] == 1:
                notify([u.id], "core.role_changed", {"role": "Y"})  # change before tick 1 reads

        clock_values = iter([0, 1, 2, 99])  # start, tick1, tick2, past-deadline

        def clock():
            return next(clock_values)

        gen = build_event_stream(u.id, max_seconds=5, tick_seconds=0, sleeper=sleeper, clock=clock)
        out = list(gen)
        assert out[0].startswith("data:")  # initial (0 unread)
        assert any('"unread_count": 1' in e for e in out[1:])  # tick after the new notify
        assert any(e.startswith(": ping") for e in out[1:])  # an unchanged tick keep-alive


def test_stream_requires_auth(synced, provision):
    provision(slug="ss2")
    r = Client().get("/api/core/notifications/stream", HTTP_HOST="ss2.localhost")
    assert r.status_code == 401


def test_stream_endpoint_streams_initial_event(synced, provision):
    tenant = provision(slug="ss4")
    with tenant_context(tenant):
        u = users.create_user("a@ss4.test", tenant, password="change-me-now")
        token = encode_tenant_token(u.id, tenant.schema_name)
    resp = Client().get(
        "/api/core/notifications/stream",
        HTTP_HOST="ss4.localhost",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )
    assert resp.status_code == 200
    assert resp["content-type"].startswith("text/event-stream")
    first = next(iter(resp.streaming_content)).decode()
    assert first.startswith("data:") and "unread_count" in first
