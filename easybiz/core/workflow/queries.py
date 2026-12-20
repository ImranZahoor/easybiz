from __future__ import annotations

from easybiz.core.workflow.enums import TaskStatus
from easybiz.core.workflow.models import ApprovalRequest, ApprovalTask, WorkflowDefinition


def step_out(step) -> dict:
    return {
        "id": str(step.id),
        "order": step.order,
        "name": step.name,
        "condition": step.condition or {},
        "approver_type": step.approver_type,
        "approver_ref": step.approver_ref,
        "fallback_role": step.fallback_role,
        "rule": step.rule,
        "min_approvals": step.min_approvals,
        "on_empty": step.on_empty,
        "require_context": step.require_context or [],
    }


def definition_out(definition) -> dict:
    return {
        "id": str(definition.id),
        "request_type": definition.request_type,
        "name": definition.name,
        "is_active": definition.is_active,
        "auto_approve_when_no_step": definition.auto_approve_when_no_step,
        "steps": [step_out(s) for s in definition.steps.all()],
    }


def request_out(request) -> dict:
    return {
        "id": str(request.id),
        "number": request.number,
        "request_type": request.request_type,
        "entity_type": request.entity_type,
        "entity_id": str(request.entity_id),
        "context": request.context or {},
        "status": request.status,
        "current_order": request.current_order,
        "tasks": [
            {
                "id": str(t.id),
                "step_order": t.step_order,
                "step_name": t.step_name,
                "assignee_id": str(t.assignee_id),
                "status": t.status,
            }
            for t in request.tasks.all()
        ],
    }


def task_out(task) -> dict:
    return {
        "id": str(task.id),
        "request_id": str(task.request_id),
        "request_number": task.request.number,
        "request_type": task.request.request_type,
        "entity_type": task.request.entity_type,
        "entity_id": str(task.request.entity_id),
        "context": task.request.context or {},
        "step_name": task.step_name,
        "status": task.status,
    }


def list_definitions() -> list[dict]:
    return [
        definition_out(d)
        for d in WorkflowDefinition.objects.prefetch_related("steps").order_by("request_type")
    ]


def get_definition(definition_id) -> dict | None:
    definition = (
        WorkflowDefinition.objects.prefetch_related("steps").filter(id=definition_id).first()
    )
    return definition_out(definition) if definition is not None else None


def my_tasks(user_id, request_type: str | None = None) -> list[dict]:
    qs = ApprovalTask.objects.filter(assignee_id=user_id, status=TaskStatus.PENDING).select_related(
        "request"
    )
    if request_type:
        qs = qs.filter(request__request_type=request_type)
    return [task_out(t) for t in qs]


def request_for_viewer(request_id, user_id) -> dict | None:
    """A request visible to the caller: its submitter or any of its assignees."""
    request = ApprovalRequest.objects.filter(id=request_id).prefetch_related("tasks").first()
    if request is None:
        return None
    if request.submitted_by != user_id and not request.tasks.filter(assignee_id=user_id).exists():
        return None
    return request_out(request)
