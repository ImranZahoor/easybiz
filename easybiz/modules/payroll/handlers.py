import logging

from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.enums import RequestStatus
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.models import PayRun

logger = logging.getLogger(__name__)

_REQUEST_TO_RUN = {
    RequestStatus.APPROVED.value: PayRunStatus.APPROVED.value,
    RequestStatus.REJECTED.value: PayRunStatus.DRAFT.value,
    RequestStatus.RETURNED.value: PayRunStatus.DRAFT.value,
    RequestStatus.CANCELLED.value: PayRunStatus.DRAFT.value,
}


def sync_run_from_request(run: PayRun) -> PayRun:
    """Reconcile a run's status from its linked approval request — covers decision paths that fire
    no handler callback (return/cancel) as well as approve/reject."""
    if run.approval_request_id is None:
        return run
    request = ApprovalRequest.objects.filter(id=run.approval_request_id).first()
    if request is None:
        return run
    target = _REQUEST_TO_RUN.get(request.status)
    if target and run.status != target:
        run.status = target
        run.save(update_fields=["status"])
    return run


class PayrollRunApprovalHandler:
    """Reconciles a pay run's status when its approval request is decided."""

    def on_approved(self, request):
        self.apply(request)

    def on_rejected(self, request):
        self.apply(request)

    def apply(self, request):
        run = PayRun.objects.filter(id=request.entity_id).first()
        if run is None:
            logger.warning("payroll: approval decision for unknown run %s", request.entity_id)
            return
        sync_run_from_request(run)


workflow.register_handler(
    "payroll.run",
    PayrollRunApprovalHandler(),
    context_keys=["pay_group_code", "period_start", "period_end", "employee_count"],
)
