from datetime import date

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.workflow.enums import RequestStatus
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.handlers import sync_run_from_request
from easybiz.modules.payroll.models import PayGroup, PayRun

PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _run_with_request(status):
    g = PayGroup.objects.create(code="m", name="M")
    run = PayRun.objects.create(
        pay_group=g, period_start=PS, period_end=PE, status=PayRunStatus.PENDING_APPROVAL.value
    )
    req = ApprovalRequest.objects.create(
        request_type="payroll.run", entity_type="payroll.run", entity_id=run.id, status=status
    )
    run.approval_request_id = req.id
    run.save(update_fields=["approval_request_id"])
    return run


@pytest.mark.parametrize(
    "req_status,expected",
    [
        (RequestStatus.APPROVED.value, PayRunStatus.APPROVED),
        (RequestStatus.REJECTED.value, PayRunStatus.DRAFT),
        (RequestStatus.RETURNED.value, PayRunStatus.DRAFT),
        (RequestStatus.CANCELLED.value, PayRunStatus.DRAFT),
    ],
)
def test_sync_run_from_request(synced, provision, req_status, expected):
    tenant = provision(slug="ph" + req_status, modules=("hr", "payroll"))
    with tenant_context(tenant):
        run = _run_with_request(req_status)
        sync_run_from_request(run)
        run.refresh_from_db()
        assert run.status == expected
