import uuid

from cryptography.fernet import Fernet
from django.test import override_settings
from django_tenants.utils import tenant_context

from easybiz.core.notifications import commands, service
from easybiz.core.notifications.models import Delivery, NotificationTemplate

_KEY = Fernet.generate_key().decode()


def test_render_for_uses_kind_default_without_override(synced, db_tenant):
    with tenant_context(db_tenant):
        subject, body, html = service.render_for("core.role_changed", "email", {})
        assert subject == "Your access was updated"


def test_render_for_uses_override(synced, db_tenant):
    with tenant_context(db_tenant):
        NotificationTemplate.objects.create(
            kind="core.role_changed", channel="email", subject="Hi {{ who }}", body="B"
        )
        subject, body, html = service.render_for("core.role_changed", "email", {"who": "Sam"})
        assert subject == "Hi Sam" and body == "B"


def test_override_is_per_channel(synced, db_tenant):
    with tenant_context(db_tenant):
        NotificationTemplate.objects.create(
            kind="core.role_changed", channel="email", subject="Email subject", body="b"
        )
        in_app_subject, _, _ = service.render_for("core.role_changed", "in_app", {})
        assert in_app_subject == "Your access was updated"


def test_render_for_html_empty_without_override(synced, db_tenant):
    with tenant_context(db_tenant):
        _, _, html = service.render_for("core.role_changed", "email", {})
        assert html == ""


def test_render_for_html_from_override(synced, db_tenant):
    with tenant_context(db_tenant):
        commands.set_template(
            "core.invite", "email", "S", "text {{ who }}", html_body="<b>{{ who }}</b>"
        )
        _, _, html = service.render_for("core.invite", "email", {"who": "Sam"})
        assert html == "<b>Sam</b>"


def test_render_for_html_escapes_interpolated_values(synced, db_tenant):
    with tenant_context(db_tenant):
        commands.set_template(
            "core.invite", "email", "S {{ who }}", "text {{ who }}", html_body="<b>{{ who }}</b>"
        )
        subject, body, html = service.render_for("core.invite", "email", {"who": "<script>&x"})
        assert html == "<b>&lt;script&gt;&amp;x</b>"  # template markup kept, value escaped
        assert body == "text <script>&x"  # text body unescaped


def test_set_template_persists_html_body(synced, db_tenant):
    from easybiz.core.notifications import queries

    with tenant_context(db_tenant):
        commands.set_template("core.invite", "email", "S", "b", html_body="<b>x</b>")
        assert queries.get_template("core.invite", "email").html_body == "<b>x</b>"


def test_template_catalog_includes_html_body(synced, db_tenant):
    from easybiz.core.notifications import queries

    with tenant_context(db_tenant):
        default = next(
            c for c in queries.template_catalog() if c["kind"] == "core.invite" and c["channel"] == "email"
        )
        assert default["html_body"] == ""
        commands.set_template("core.invite", "email", "S", "b", html_body="<i>y</i>")
        over = next(
            c for c in queries.template_catalog() if c["kind"] == "core.invite" and c["channel"] == "email"
        )
        assert over["html_body"] == "<i>y</i>"


@override_settings(EASYBIZ_SECRET_KEY=_KEY)
def test_notify_delivery_uses_override_subject(synced, provision):
    from easybiz.core.notifications.kinds import NotificationKind, register_kind

    tenant = provision(slug="tpl1")
    register_kind(
        NotificationKind(
            key="test.tpl",
            title_template="default",
            allowed_channels=frozenset({"email"}),
            default_channels=frozenset({"email"}),
        )
    )
    from easybiz.core.users import service as users

    with tenant_context(tenant):
        u = users.create_user("t@tpl1.test", tenant, password="change-me-now")
        commands.set_channel_config("email", is_enabled=True, config={}, secret="pw")
        NotificationTemplate.objects.create(
            kind="test.tpl", channel="email", subject="Overridden", body="x"
        )
        service.notify([u.id], "test.tpl", {})
        assert Delivery.objects.get(channel="email").payload["subject"] == "Overridden"
