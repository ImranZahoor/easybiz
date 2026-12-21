from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.iam.models import Role

PAYROLL_PERMS = {
    "payroll.component.read", "payroll.component.manage",
    "payroll.structure.read", "payroll.structure.manage",
    "payroll.paygroup.read", "payroll.paygroup.manage",
    "payroll.salary.read", "payroll.salary.manage",
    "payroll.run.read", "payroll.run.manage", "payroll.run.approve", "payroll.run.pay",
    "payroll.payslip.read", "payroll.payslip.read_own",
}


def test_permissions_synced(synced, provision):
    tenant = provision(slug="pm1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        assert PAYROLL_PERMS <= iam.assignable_permissions(tenant)


def test_roles_seeded(synced, provision):
    tenant = provision(slug="pm2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        admin = iam.role_permissions(Role.objects.get(name="payroll_admin"))
        approver = iam.role_permissions(Role.objects.get(name="payroll_approver"))
        assert {"payroll.run.manage", "payroll.run.pay", "payroll.component.manage", "payroll.payslip.read"} <= set(admin)
        assert "payroll.run.approve" not in admin  # maker, not checker
        assert {"payroll.run.approve", "payroll.run.read", "payroll.payslip.read"} <= set(approver)
        assert "payroll.run.pay" not in approver


def test_menu_entries(synced, provision):
    tenant = provision(slug="pm3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        routes = {m["route"] for m in iam.menu_for(tenant, iam.assignable_permissions(tenant))}
        assert {"/payroll/pay-runs", "/payroll/approvals", "/payroll/payslips", "/payroll/components"} <= routes


def test_grant_read_own_to_hr_employee(synced, provision):
    tenant = provision(slug="pm4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        assert "payroll.payslip.read_own" in iam.role_permissions(Role.objects.get(name="hr_employee"))
