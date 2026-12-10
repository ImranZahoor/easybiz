from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam


def test_hr_module_enables_and_declares_permissions_and_roles(synced, provision):
    tenant = provision(slug="hrm", modules=("hr",))
    with tenant_context(tenant):
        perms = iam.assignable_permissions(tenant)
        assert {"hr.employee.read", "hr.employee.manage", "hr.position.manage"} <= set(perms)
        roles = {r.name for r in iam.list_roles()}
        assert {"hr_admin", "hr_manager"} <= roles
