from __future__ import annotations

import logging
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.iam.models import UserRole
from easybiz.core.iam.policy import evaluate_condition
from easybiz.core.kernel import capabilities
from easybiz.core.numbering import service as numbering
from easybiz.core.workflow.models import ApprovalRequest, ApprovalTask, WorkflowDefinition

logger = logging.getLogger(__name__)

_handlers: dict = {}


def register_handler(request_type: str, handler) -> None:
    _handlers[request_type] = handler


def get_handler(request_type: str):
    return _handlers.get(request_type)


def _role_holders(role_name: str) -> list[UUID]:
    return list(
        UserRole.objects.filter(role__name=role_name).values_list("user_id", flat=True)
    )


def resolve_assignees(step, request) -> list[UUID]:
    """Approver user ids for a step, with the submitter removed (separation of duties)."""
    if step.approver_type == "role":
        candidates = _role_holders(step.approver_ref)
    elif step.approver_type == "user":
        candidates = [UUID(step.approver_ref)] if step.approver_ref else []
    elif step.approver_type == "employee_manager":
        level = _employee_manager_level(request, step)
        provider = capabilities.get(EmployeeProvider, optional=True)
        chain = provider.manager_chain(request.submitted_by, level) if provider else []
        candidates = [chain[level - 1]] if len(chain) >= level else []
    elif step.approver_type == "org_manager":
        from easybiz.core.org import service as org

        unit = org.unit_for_user(request.submitted_by)
        candidates = [unit.manager_id] if unit and unit.manager_id else []
    else:
        candidates = []
    seen: set = set()
    out: list[UUID] = []
    for uid in candidates:
        if uid and uid != request.submitted_by and uid not in seen:
            seen.add(uid)
            out.append(uid)
    return out


def _employee_manager_level(request, step) -> int:
    """How many `employee_manager` steps up to and including this one (1-based)."""
    definition = step.definition
    prior = [
        s
        for s in definition.steps.all()
        if s.approver_type == "employee_manager" and s.order <= step.order
    ]
    return len(prior)


def _condition_applies(step, context: dict) -> bool:
    if not step.condition:
        return True
    return evaluate_condition(step.condition, {"context": context})


def _open_step(request, step, assignees) -> None:
    request.current_order = step.order
    request.save(update_fields=["current_order"])
    for uid in assignees:
        ApprovalTask.objects.create(
            request=request, step_order=step.order, step_name=step.name, assignee_id=uid
        )


def _finalize_approved(request) -> None:
    request.status = "approved"
    request.decided_at = timezone.now()
    request.save(update_fields=["status", "decided_at"])


def _request_number() -> str:
    from easybiz.core.numbering.models import NumberSequence

    if not NumberSequence.objects.filter(doc_type="workflow_request").exists():
        numbering.configure("workflow_request", format="WF-{YYYY}-{SEQ}", padding=5, gapless=False)
    return numbering.next_number("workflow_request")


def submit(request_type, *, entity_type, entity_id, submitted_by, context=None) -> ApprovalRequest:
    """Create an approval request and open its first applicable, staffable step."""
    context = context or {}
    with transaction.atomic():
        request = ApprovalRequest.objects.create(
            number=_request_number(),
            request_type=request_type,
            entity_type=entity_type,
            entity_id=entity_id,
            submitted_by=submitted_by,
            context=context,
        )
        definition = WorkflowDefinition.objects.filter(
            request_type=request_type, is_active=True
        ).first()
        if definition is None:
            _finalize_approved(request)
            return request
        for step in definition.steps.all():
            if not _condition_applies(step, context):
                continue
            assignees = resolve_assignees(step, request)
            if assignees:
                _open_step(request, step, assignees)
                return request
            if step.on_empty == "skip":
                continue
            request.current_order = step.order
            request.save(update_fields=["current_order"])
            logger.warning("workflow %s blocked: step %s has no approver", request.id, step.name)
            return request
        if definition.auto_approve_when_no_step:
            _finalize_approved(request)
        return request


def my_tasks(user_id) -> list[ApprovalTask]:
    return list(
        ApprovalTask.objects.filter(assignee_id=user_id, status="pending").select_related("request")
    )
