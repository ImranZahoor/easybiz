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
from easybiz.core.workflow.commands import WorkflowError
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
        provider = capabilities.get(EmployeeProvider, range=">=1.2.0", optional=True)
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
    _notify_assigned(request, assignees, step.name)


def _finalize(request, status: str) -> None:
    """Set the terminal status, call the module handler in this txn, notify, publish."""
    request.status = status
    request.decided_at = timezone.now()
    request.save(update_fields=["status", "decided_at"])
    handler = get_handler(request.request_type)
    if handler is not None:
        if status == "approved":
            handler.on_approved(request)
        elif status == "rejected":
            handler.on_rejected(request)
    _notify_decided(request)
    from easybiz.core.events import service as events

    events.publish(f"workflow.request.{status}", {"request_id": str(request.id)}, producer="core")


def _block(request, step, reason: str) -> None:
    request.current_order = step.order
    request.save(update_fields=["current_order"])
    logger.warning("workflow %s blocked at step %s: %s", request.id, step.name, reason)


def _missing_required(step, context: dict) -> list[str]:
    """Required context paths that are absent — such a step must fail closed, not be skipped."""
    missing = []
    for path in step.require_context or []:
        node = context
        for part in str(path).split("."):
            if not isinstance(node, dict) or part not in node:
                missing.append(path)
                break
            node = node[part]
    return missing


def _advance(request, definition, after_order: int, *, finalize_when_done: bool) -> None:
    """Open the next applicable, staffable step after `after_order`; else block or finalize."""
    for step in definition.steps.all():
        if step.order <= after_order:
            continue
        if _missing_required(step, request.context):
            _block(request, step, "required context missing")  # fail closed, never silently skip
            return
        if not _condition_applies(step, request.context):
            continue
        assignees = resolve_assignees(step, request)
        if assignees:
            _open_step(request, step, assignees)
            return
        if step.on_empty == "skip":
            continue
        _block(request, step, "no eligible approver")
        return
    if finalize_when_done:
        _finalize(request, "approved")
    else:
        logger.info("workflow %s: no applicable step and auto-approve off; left pending", request.id)


def _notify_assigned(request, assignees, step_name) -> None:
    from easybiz.core.notifications import service as notifications

    notifications.notify(
        list(assignees),
        "core.workflow.task_assigned",
        {"number": request.number, "step": step_name, "request_type": request.request_type},
    )


def _notify_decided(request) -> None:
    from easybiz.core.notifications import service as notifications

    notifications.notify(
        [request.submitted_by],
        "core.workflow.decided",
        {"number": request.number, "status": request.status, "request_type": request.request_type},
    )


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
            _finalize(request, "approved")
            return request
        _advance(request, definition, 0, finalize_when_done=definition.auto_approve_when_no_step)
        return request


def _active_step(request):
    definition = WorkflowDefinition.objects.filter(
        request_type=request.request_type, is_active=True
    ).first()
    if definition is None:
        return None, None
    step = definition.steps.filter(order=request.current_order).first()
    return definition, step


def _step_satisfied(request, step, step_order) -> bool:
    tasks = request.tasks.filter(step_order=step_order)
    approved = tasks.filter(status="approved").count()
    if step is None or step.rule == "all_of":
        return not tasks.exclude(status__in=["approved", "skipped"]).exists()
    return approved >= (step.min_approvals or 1)


def _skip_pending_siblings(request, step_order, *, exclude_id=None) -> None:
    qs = request.tasks.filter(step_order=step_order, status="pending")
    if exclude_id:
        qs = qs.exclude(id=exclude_id)
    qs.update(status="skipped")


def act(task_id, actor_id, decision, *, comment="", delegate_to=None) -> ApprovalRequest:
    """Record an approver's decision and advance / finalize the request."""
    with transaction.atomic():
        # Lock the request FIRST (then the task) so concurrent approvers serialize on one row
        # and losers hit the clean status guards below rather than deadlocking on sibling skips.
        request_id = (
            ApprovalTask.objects.filter(id=task_id).values_list("request_id", flat=True).first()
        )
        if request_id is None:
            raise WorkflowError("task not found", 404)
        request = ApprovalRequest.objects.select_for_update().get(id=request_id)
        task = ApprovalTask.objects.select_for_update().get(id=task_id)
        if request.status != "pending":
            raise WorkflowError("request is already decided", 409)
        if task.status != "pending":
            raise WorkflowError("task is already acted", 409)
        if task.assignee_id != actor_id:
            raise WorkflowError("not your task", 403)
        now = timezone.now()
        task.acted_by, task.acted_at, task.comment = actor_id, now, comment

        if decision == "delegate":
            if not delegate_to or delegate_to in (request.submitted_by, actor_id):
                raise WorkflowError("invalid delegate target", 400)
            task.delegated_to = delegate_to
            task.assignee_id = delegate_to
            task.acted_by, task.acted_at = None, None
            task.save()
            _notify_assigned(request, [delegate_to], task.step_name)
            return request
        if decision == "return":
            task.status = "returned"
            task.save()
            _skip_pending_siblings(request, task.step_order, exclude_id=task.id)
            request.status, request.decided_at = "returned", now
            request.save(update_fields=["status", "decided_at"])
            _notify_decided(request)
            return request
        if decision == "reject":
            task.status = "rejected"
            task.save()
            _skip_pending_siblings(request, task.step_order, exclude_id=task.id)
            _finalize(request, "rejected")
            return request
        if decision == "approve":
            task.status = "approved"
            task.save()
            definition, step = _active_step(request)
            if _step_satisfied(request, step, task.step_order):
                _skip_pending_siblings(request, task.step_order, exclude_id=task.id)
                if definition is None:
                    # The active definition was removed mid-flight — fail closed (do not approve).
                    logger.warning("workflow %s: active definition gone mid-flight; left pending", request.id)
                else:
                    _advance(request, definition, task.step_order, finalize_when_done=True)
            return request
        raise WorkflowError(f"unknown decision {decision!r}", 400)


def my_tasks(user_id) -> list[ApprovalTask]:
    return list(
        ApprovalTask.objects.filter(assignee_id=user_id, status="pending").select_related("request")
    )
