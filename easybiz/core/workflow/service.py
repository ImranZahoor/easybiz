from __future__ import annotations

import logging
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.events import service as events
from easybiz.core.iam.models import UserRole
from easybiz.core.iam.policy import evaluate_condition
from easybiz.core.kernel import capabilities
from easybiz.core.notifications import service as notifications
from easybiz.core.numbering import service as numbering
from easybiz.core.numbering.models import NumberSequence
from easybiz.core.org import service as org
from easybiz.core.workflow.commands import WorkflowError
from easybiz.core.workflow.enums import ApproverType, Decision, OnEmpty, RequestStatus, StepRule, TaskStatus
from easybiz.core.workflow.models import ApprovalRequest, ApprovalTask, WorkflowDefinition

logger = logging.getLogger(__name__)

handlers: dict = {}
# The context keys each request type's submit() provides — declared at registration so the
# workflow-admin UI can offer them as the pick-list for a step's required-context.
handler_context_keys: dict[str, list[str]] = {}


def register_handler(request_type: str, handler, *, context_keys=()) -> None:
    handlers[request_type] = handler
    handler_context_keys[request_type] = list(context_keys)


def get_handler(request_type: str):
    return handlers.get(request_type)


def registered_request_types() -> list[dict]:
    """Each request type with a registered handler, and the context keys it provides."""
    return [
        {"request_type": rt, "context_keys": handler_context_keys.get(rt, [])}
        for rt in sorted(handlers)
    ]


def role_holders(role_name: str) -> list[UUID]:
    return list(UserRole.objects.filter(role__name=role_name).values_list("user_id", flat=True))


def employee_manager_level(step) -> int:
    """How many employee_manager steps up to and including this one (1-based)."""
    prior = [
        s
        for s in step.definition.steps.all()
        if s.approver_type == ApproverType.EMPLOYEE_MANAGER and s.order <= step.order
    ]
    return len(prior)


def resolve_assignees(step, request) -> list[UUID]:
    """Approver user ids for a step, with the submitter removed (separation of duties)."""
    if step.approver_type == ApproverType.ROLE:
        candidates = role_holders(step.approver_ref)
    elif step.approver_type == ApproverType.USER:
        candidates = [UUID(step.approver_ref)] if step.approver_ref else []
    elif step.approver_type == ApproverType.EMPLOYEE_MANAGER:
        level = employee_manager_level(step)
        provider = capabilities.get(EmployeeProvider, range=">=1.2.0", optional=True)
        chain = provider.manager_chain(request.submitted_by, level) if provider else []
        candidates = [chain[level - 1]] if len(chain) >= level else []
    elif step.approver_type == ApproverType.ORG_MANAGER:
        unit = org.unit_for_user(request.submitted_by)
        candidates = [unit.manager_id] if unit and unit.manager_id else []
    else:
        candidates = []
    out = without_submitter(candidates, request.submitted_by)
    if not out and step.fallback_role:
        out = without_submitter(role_holders(step.fallback_role), request.submitted_by)
    return out


def without_submitter(candidates, submitter_id) -> list[UUID]:
    seen: set = set()
    out: list[UUID] = []
    for uid in candidates:
        if uid and uid != submitter_id and uid not in seen:
            seen.add(uid)
            out.append(uid)
    return out


def condition_applies(step, context: dict) -> bool:
    if not step.condition:
        return True
    return evaluate_condition(step.condition, {"context": context})


def missing_required(step, context: dict) -> list[str]:
    missing = []
    for path in step.require_context or []:
        node = context
        for part in str(path).split("."):
            if not isinstance(node, dict) or part not in node:
                missing.append(path)
                break
            node = node[part]
    return missing


def notify_assigned(request, assignees, step_name) -> None:
    notifications.notify(
        list(assignees),
        "core.workflow.task_assigned",
        {"number": request.number, "step": step_name, "request_type": request.request_type},
    )


def notify_decided(request) -> None:
    if not request.submitted_by:  # a request filed for an unlinked employee has no user to notify
        return
    notifications.notify(
        [request.submitted_by],
        "core.workflow.decided",
        {"number": request.number, "status": request.status, "request_type": request.request_type},
    )


def open_step(request, step, assignees, *, notify=True) -> None:
    request.current_order = step.order
    request.save(update_fields=["current_order"])
    for uid in assignees:
        ApprovalTask.objects.create(
            request=request, step_order=step.order, step_name=step.name, assignee_id=uid
        )
    if notify:
        notify_assigned(request, assignees, step.name)


def block(request, step, reason: str) -> None:
    request.current_order = step.order
    request.save(update_fields=["current_order"])
    logger.warning("workflow %s blocked at step %s: %s", request.id, step.name, reason)


def finalize(request, status: str) -> None:
    request.status = status
    request.decided_at = timezone.now()
    request.save(update_fields=["status", "decided_at"])
    handler = get_handler(request.request_type)
    if handler is not None:
        if status == RequestStatus.APPROVED:
            handler.on_approved(request)
        elif status == RequestStatus.REJECTED:
            handler.on_rejected(request)
    notify_decided(request)
    events.publish(f"workflow.request.{status}", {"request_id": str(request.id)}, producer="core")


def advance(request, definition, after_order: int, *, finalize_when_done: bool, notify=True) -> None:
    """Open the next applicable, staffable step after after_order; else block or finalize."""
    for step in definition.steps.all():
        if step.order <= after_order:
            continue
        if missing_required(step, request.context):
            block(request, step, "required context missing")
            return
        if not condition_applies(step, request.context):
            continue
        assignees = resolve_assignees(step, request)
        if assignees:
            open_step(request, step, assignees, notify=notify)
            return
        if step.on_empty == OnEmpty.SKIP:
            continue
        block(request, step, "no eligible approver")
        return
    if finalize_when_done:
        finalize(request, RequestStatus.APPROVED.value)
    else:
        logger.info("workflow %s: no applicable step and auto-approve off; left pending", request.id)


def request_number() -> str:
    if not NumberSequence.objects.filter(doc_type="workflow_request").exists():
        numbering.configure("workflow_request", format="WF-{YYYY}-{SEQ}", padding=5, gapless=False)
    return numbering.next_number("workflow_request")


def submit(request_type, *, entity_type, entity_id, submitted_by, context=None, notify=True) -> ApprovalRequest:
    """Create an approval request and open its first applicable, staffable step.

    `notify=False` suppresses the task-assigned notification — used by the one-time cutover
    backfill so migrating existing items doesn't blast approvers with a notification each.
    """
    context = context or {}
    with transaction.atomic():
        request = ApprovalRequest.objects.create(
            number=request_number(),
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
            # Fail closed: a caller asking for approval with no active definition is a
            # misconfiguration — leave the request PENDING (unactionable) rather than
            # silently auto-approving and running side-effecting handlers.
            logger.warning(
                "workflow %s: no active definition for %s; left pending (fail-closed)",
                request.id,
                request_type,
            )
            return request
        advance(request, definition, 0, finalize_when_done=definition.auto_approve_when_no_step, notify=notify)
        return request


def active_step(request):
    definition = WorkflowDefinition.objects.filter(
        request_type=request.request_type, is_active=True
    ).first()
    if definition is None:
        return None, None
    return definition, definition.steps.filter(order=request.current_order).first()


def step_satisfied(request, step, step_order) -> bool:
    tasks = request.tasks.filter(step_order=step_order)
    if step is None or step.rule == StepRule.ALL_OF:
        return not tasks.exclude(
            status__in=[TaskStatus.APPROVED, TaskStatus.SKIPPED]
        ).exists()
    return tasks.filter(status=TaskStatus.APPROVED).count() >= (step.min_approvals or 1)


def skip_pending_siblings(request, step_order, *, exclude_id=None) -> None:
    qs = request.tasks.filter(step_order=step_order, status=TaskStatus.PENDING)
    if exclude_id:
        qs = qs.exclude(id=exclude_id)
    qs.update(status=TaskStatus.SKIPPED.value)


def act(task_id, actor_id, decision, *, comment="", delegate_to=None) -> ApprovalRequest:
    """Record an approver's decision and advance / finalize the request."""
    with transaction.atomic():
        request_id = (
            ApprovalTask.objects.filter(id=task_id).values_list("request_id", flat=True).first()
        )
        if request_id is None:
            raise WorkflowError("task not found", 404)
        request = ApprovalRequest.objects.select_for_update().get(id=request_id)
        task = ApprovalTask.objects.select_for_update().get(id=task_id)
        if request.status != RequestStatus.PENDING:
            raise WorkflowError("request is already decided", 409)
        if task.status != TaskStatus.PENDING:
            raise WorkflowError("task is already acted", 409)
        if task.assignee_id != actor_id:
            raise WorkflowError("not your task", 403)
        now = timezone.now()
        task.acted_by, task.acted_at, task.comment = actor_id, now, comment

        if decision == Decision.DELEGATE:
            if not delegate_to or delegate_to in (request.submitted_by, actor_id):
                raise WorkflowError("invalid delegate target", 400)
            task.delegated_to = delegate_to
            task.assignee_id = delegate_to
            task.acted_by, task.acted_at = None, None
            task.save()
            notify_assigned(request, [delegate_to], task.step_name)
            return request
        if decision == Decision.RETURN:
            task.status = TaskStatus.RETURNED.value
            task.save()
            skip_pending_siblings(request, task.step_order, exclude_id=task.id)
            request.status, request.decided_at = RequestStatus.RETURNED.value, now
            request.save(update_fields=["status", "decided_at"])
            notify_decided(request)
            return request
        if decision == Decision.REJECT:
            task.status = TaskStatus.REJECTED.value
            task.save()
            skip_pending_siblings(request, task.step_order, exclude_id=task.id)
            finalize(request, RequestStatus.REJECTED.value)
            return request
        if decision == Decision.APPROVE:
            task.status = TaskStatus.APPROVED.value
            task.save()
            definition, step = active_step(request)
            if step_satisfied(request, step, task.step_order):
                skip_pending_siblings(request, task.step_order, exclude_id=task.id)
                if definition is None:
                    logger.warning("workflow %s: active definition gone mid-flight; left pending", request.id)
                else:
                    advance(request, definition, task.step_order, finalize_when_done=True)
            return request
        raise WorkflowError(f"unknown decision {decision!r}", 400)


def my_tasks(user_id) -> list[ApprovalTask]:
    return list(
        ApprovalTask.objects.filter(assignee_id=user_id, status=TaskStatus.PENDING).select_related(
            "request"
        )
    )
