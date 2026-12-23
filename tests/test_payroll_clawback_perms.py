from django_tenants.utils import tenant_context

from easybiz.core.iam.models import Role, RolePermission


def test_payroll_admin_has_clawback_perms(synced, provision):
    tenant = provision(slug="cbp1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        role = Role.objects.get(name="payroll_admin")
        perms = set(RolePermission.objects.filter(role=role).values_list("permission", flat=True))
        assert {"payroll.clawback.read", "payroll.clawback.manage"} <= perms
