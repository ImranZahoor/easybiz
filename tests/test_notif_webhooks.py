import pytest
from cryptography.fernet import Fernet
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.notifications import commands, queries
from easybiz.core.notifications.webhooks import validate_webhook_url

_KEY = Fernet.generate_key().decode()


def test_validate_rejects_insecure_and_internal():
    for bad in ["http://93.184.216.34", "https://127.0.0.1", "https://10.0.0.1", "https://169.254.169.254"]:
        with pytest.raises(DomainError):
            validate_webhook_url(bad)


def test_validate_accepts_public_https():
    validate_webhook_url("https://93.184.216.34/hook")  # literal public IP → no DNS


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_set_webhook_encrypts_secret_and_hides_it(synced, db_tenant):
    with tenant_context(db_tenant):
        commands.set_webhook(
            None, url="https://93.184.216.34/h", kinds=["core.role_changed"], is_active=True, secret="shh"
        )
        from easybiz.core.notifications.models import Webhook

        row = Webhook.objects.get()
        assert row.secret_enc and row.secret_enc != "shh"
        listing = queries.list_webhooks()
        assert "shh" not in str(listing)
        assert listing[0]["secret_configured"] is True


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_active_webhooks_for_kind(synced, db_tenant):
    with tenant_context(db_tenant):
        commands.set_webhook(None, url="https://93.184.216.34/a", kinds=["core.role_changed"], is_active=True)
        commands.set_webhook(None, url="https://93.184.216.34/b", kinds=["core.role_changed"], is_active=False)
        commands.set_webhook(None, url="https://93.184.216.34/c", kinds=["core.invite"], is_active=True)
        hooks = queries.active_webhooks_for_kind("core.role_changed")
        assert [h.url for h in hooks] == ["https://93.184.216.34/a"]
