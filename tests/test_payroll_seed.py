from django_tenants.utils import tenant_context

from easybiz.core.workflow.models import WorkflowDefinition, WorkflowStep
from easybiz.modules.payroll.seed import seed_defaults


def test_run_workflow_seeded(synced, provision):
    tenant = provision(slug="ps1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        defs = WorkflowDefinition.objects.filter(request_type="payroll.run", is_active=True)
        assert defs.count() == 1
        step = WorkflowStep.objects.get(definition=defs.first())
        assert step.approver_type == "role" and step.approver_ref == "payroll_approver"
        assert step.fallback_role == "hr_admin"


def test_seed_defaults_idempotent(synced, provision):
    tenant = provision(slug="ps2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        seed_defaults()
        seed_defaults()
        assert WorkflowDefinition.objects.filter(request_type="payroll.run").count() == 1
