import hashlib
import hmac
import uuid

from cryptography.fernet import Fernet
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import channels, commands
from easybiz.core.notifications.channels import WebhookChannel
from easybiz.core.notifications.models import Delivery
from easybiz.core.notifications.service import notify

_KEY = Fernet.generate_key().decode()


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_notify_fans_out_to_webhook_without_recipients(synced, db_tenant):
    with tenant_context(db_tenant):
        commands.set_webhook(
            None, url="https://93.184.216.34/h", kinds=["core.role_changed"], is_active=True, secret="s"
        )
        notify([], "core.role_changed", {"role": "X"})
        d = Delivery.objects.get(channel="webhook")
        assert d.target == "https://93.184.216.34/h"
        assert d.payload["data"]["kind"] == "core.role_changed"


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_webhook_channel_posts_signed(synced, db_tenant, monkeypatch):
    captured = {}

    def fake_post(url, pinned_ip, data, headers, timeout):
        captured.update(url=url, data=data, headers=headers)
        return 200

    monkeypatch.setattr(channels, "_http_post", fake_post)
    with tenant_context(db_tenant):
        wh = commands.set_webhook(
            None, url="https://93.184.216.34/h", kinds=["core.role_changed"], is_active=True, secret="s"
        )
        res = WebhookChannel().deliver(
            target=wh.url,
            subject="S",
            body="B",
            data={"kind": "core.role_changed", "context": {"role": "X"}, "webhook_id": str(wh.id)},
        )
        assert res.ok
        expected = "sha256=" + hmac.new(b"s", captured["data"], hashlib.sha256).hexdigest()
        assert captured["headers"]["X-Easybiz-Signature"] == expected


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_webhook_non_2xx_fails(synced, db_tenant, monkeypatch):
    monkeypatch.setattr(channels, "_http_post", lambda *a, **k: 500)
    with tenant_context(db_tenant):
        wh = commands.set_webhook(
            None, url="https://93.184.216.34/h", kinds=["core.role_changed"], is_active=True
        )
        res = WebhookChannel().deliver(
            target=wh.url, subject="S", body="B",
            data={"kind": "core.role_changed", "context": {}, "webhook_id": str(wh.id)},
        )
        assert not res.ok


def test_webhook_private_target_not_posted(synced, db_tenant, monkeypatch):
    calls = {"n": 0}

    def fake_post(*a, **k):
        calls["n"] += 1
        return 200

    monkeypatch.setattr(channels, "_http_post", fake_post)
    with tenant_context(db_tenant):
        res = WebhookChannel().deliver(
            target="https://127.0.0.1/h", subject="S", body="B",
            data={"kind": "k", "context": {}, "webhook_id": str(uuid.uuid4())},
        )
        assert not res.ok and calls["n"] == 0
