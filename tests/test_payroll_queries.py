import uuid
from datetime import date

from django_tenants.utils import tenant_context

from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.payroll import queries
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.models import PayGroup, PayRun, Payslip

PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def test_own_payslips_returns_only_the_callers(synced, provision):
    tenant = provision(slug="pq1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = PayGroup.objects.create(code="m", name="M")
        mine, other = uuid.uuid4(), uuid.uuid4()
        Payslip.objects.create(employee_id=mine, pay_group=g, period_start=PS, period_end=PE)
        Payslip.objects.create(employee_id=other, pay_group=g, period_start=PS, period_end=PE)
        assert {p.employee_id for p in queries.own_payslips(mine)} == {mine}


def test_run_detail_reconciles_returned_to_draft(synced, provision):
    tenant = provision(slug="pq2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = PayGroup.objects.create(code="m", name="M")
        run = PayRun.objects.create(
            pay_group=g, period_start=PS, period_end=PE, status=PayRunStatus.PENDING_APPROVAL.value
        )
        req = ApprovalRequest.objects.create(
            request_type="payroll.run", entity_type="payroll.run", entity_id=run.id, status="returned"
        )
        run.approval_request_id = req.id
        run.save(update_fields=["approval_request_id"])
        assert queries.run_detail(run.id).status == PayRunStatus.DRAFT
