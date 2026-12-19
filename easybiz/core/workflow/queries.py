from __future__ import annotations

from easybiz.core.workflow.models import WorkflowDefinition


def _step_out(step) -> dict:
    return {
        "id": str(step.id),
        "order": step.order,
        "name": step.name,
        "condition": step.condition or {},
        "approver_type": step.approver_type,
        "approver_ref": step.approver_ref,
        "rule": step.rule,
        "min_approvals": step.min_approvals,
        "on_empty": step.on_empty,
        "require_context": step.require_context or [],
    }


def _definition_out(definition) -> dict:
    return {
        "id": str(definition.id),
        "request_type": definition.request_type,
        "name": definition.name,
        "is_active": definition.is_active,
        "auto_approve_when_no_step": definition.auto_approve_when_no_step,
        "steps": [_step_out(s) for s in definition.steps.all()],
    }


def list_definitions() -> list[dict]:
    return [
        _definition_out(d)
        for d in WorkflowDefinition.objects.prefetch_related("steps").order_by("request_type")
    ]


def get_definition(definition_id) -> dict | None:
    definition = (
        WorkflowDefinition.objects.prefetch_related("steps").filter(id=definition_id).first()
    )
    return _definition_out(definition) if definition is not None else None
