import uuid

from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.iam.models import Role, RolePermission, UserRole


def test_has_permission_wildcards():
    assert iam.has_permission({"*"}, "core.module.read")
    assert iam.has_permission({"core.module.read"}, "core.module.read")
    assert iam.has_permission({"core.*"}, "core.module.read")
    assert not iam.has_permission({"other.*"}, "core.module.read")
    assert not iam.has_permission(set(), "core.module.read")


def test_permissions_for_unions_roles(synced, db_tenant):
    uid = uuid.uuid4()
    with tenant_context(db_tenant):
        r1 = Role.objects.create(name="a")
        r2 = Role.objects.create(name="b")
        RolePermission.objects.create(role=r1, permission="core.module.read")
        RolePermission.objects.create(role=r2, permission="demo.widget.read")
        UserRole.objects.create(user_id=uid, role=r1)
        UserRole.objects.create(user_id=uid, role=r2)
        assert iam.permissions_for(uid) == {"core.module.read", "demo.widget.read"}


def test_menu_for_filters_by_permission(synced, db_tenant):
    from easybiz.core.kernel import lifecycle

    lifecycle.enable_module(db_tenant, "demo")  # demo manifest menu is empty
    with tenant_context(db_tenant):
        # no permissions at all -> only Home (ungated), no gated core item, no module item
        assert iam.menu_for(db_tenant, set()) == [
            {"module": "core", "label": "Home", "route": "/"},
        ]
        # "*" grants the gated core items too; Home stays first; the demo manifest's menu is still empty
        assert iam.menu_for(db_tenant, {"*"}) == [
            {"module": "core", "label": "Home", "route": "/"},
            {"module": "core", "label": "Users", "route": "/users"},
            {"module": "core", "label": "Roles", "route": "/roles"},
            {"module": "core", "label": "Org tree", "route": "/org-tree"},
            {"module": "core", "label": "Policies", "route": "/policies"},
            {"module": "core", "label": "Workflows", "route": "/workflows"},
            {"module": "core", "label": "API keys", "route": "/apikeys"},
            {"module": "core", "label": "Audit log", "route": "/audit-log"},
            {"module": "core", "label": "Notifications", "route": "/notifications"},
            {"module": "core", "label": "Document templates", "route": "/document-templates"},
            {"module": "core", "label": "Reports", "route": "/reports"},
            {"module": "core", "label": "Settings", "route": "/settings"},
        ]
