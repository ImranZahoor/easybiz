import logging

from easybiz.core.workflow import service as workflow
from easybiz.modules.payroll.models import PayRun
from easybiz.modules.payroll.reconcile import sync_run_from_request

logger = logging.getLogger(__name__)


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
