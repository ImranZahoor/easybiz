from easybiz.core.workflow.enums import RequestStatus
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.models import PayRun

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
