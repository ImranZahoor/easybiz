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


def test_lop_component_seeded(synced, provision):
    from easybiz.modules.payroll.models import PayComponent

    tenant = provision(slug="ps3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        lops = PayComponent.objects.filter(code="lop")
        assert lops.count() == 1
        assert lops.first().config["formula"] == "salary_amount / period_working_days * lop_days"
        seed_defaults()
        seed_defaults()
        assert PayComponent.objects.filter(code="lop").count() == 1


def test_loan_marker_and_numbering_seeded(synced, provision):
    from easybiz.core.numbering import service as numbering
    from easybiz.modules.payroll.models import PayComponent

    tenant = provision(slug="ps4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        assert PayComponent.objects.filter(code="loan").count() == 1
        assert numbering.next_number("payroll_loan").startswith("LN-")
        seed_defaults()
        assert PayComponent.objects.filter(code="loan").count() == 1


def test_arrears_marker_seeded(synced, provision):
    from easybiz.modules.payroll.models import PayComponent

    tenant = provision(slug="ps5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        assert PayComponent.objects.filter(code="arrears", kind="earning").count() == 1
        seed_defaults()
        assert PayComponent.objects.filter(code="arrears").count() == 1


def test_seed_defaults_idempotent(synced, provision):
    tenant = provision(slug="ps2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        seed_defaults()
        seed_defaults()
        assert WorkflowDefinition.objects.filter(request_type="payroll.run").count() == 1
