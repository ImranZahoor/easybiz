from django.core.management import call_command
from django_tenants.utils import tenant_context

from easybiz.core.iam.models import Role, UserRole
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.models import PayComponent, PayGroup, PayRun


def test_seed_creates_demo_and_is_idempotent(synced, provision):
    tenant = provision(slug="demo", modules=("hr", "payroll"))
    call_command("seed_payroll_demo", "demo")
    with tenant_context(tenant):
        assert PayGroup.objects.filter(code="monthly").exists()
        assert PayComponent.objects.count() == 5
        statuses = set(PayRun.objects.values_list("status", flat=True))
        assert PayRunStatus.PAID in statuses and PayRunStatus.DRAFT in statuses
        approver_role = Role.objects.get(name="payroll_approver")
        assert UserRole.objects.filter(role=approver_role).count() == 2

    call_command("seed_payroll_demo", "demo")  # idempotent
    with tenant_context(tenant):
        assert PayRun.objects.count() == 2
        assert PayComponent.objects.count() == 5
