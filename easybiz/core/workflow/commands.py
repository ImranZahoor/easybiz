from __future__ import annotations

from uuid import UUID

from django.db import transaction

from easybiz.core.errors import DomainError
from easybiz.core.iam import policy
from easybiz.core.workflow.enums import ApproverType, OnEmpty, StepRule
from easybiz.core.workflow.models import WorkflowDefinition, WorkflowStep


class WorkflowError(DomainError):
    """A workflow operation failed."""


def validate_step(step: dict) -> None:
    if step.get("approver_type") not in set(ApproverType):
        raise WorkflowError(f"invalid approver_type {step.get('approver_type')!r}", 400)
    if step.get("rule", StepRule.ALL_OF) not in set(StepRule):
        raise WorkflowError(f"invalid rule {step.get('rule')!r}", 400)
    if step.get("on_empty", OnEmpty.BLOCK) not in set(OnEmpty):
        raise WorkflowError(f"invalid on_empty {step.get('on_empty')!r}", 400)
    if step.get("min_approvals", 1) < 1:
        raise WorkflowError("min_approvals must be >= 1", 400)
    if not isinstance(step.get("require_context", []), list):
        raise WorkflowError("require_context must be a list", 400)
    condition = step.get("condition") or {}
    if condition:
        try:
            policy.validate_condition(condition)
        except Exception as exc:  # noqa: BLE001 — PolicyError → 400
            raise WorkflowError(f"invalid step condition: {exc}", 400) from exc


def set_definition(
    definition_id,
    *,
    request_type: str,
    name: str,
    is_active: bool,
    auto_approve_when_no_step: bool,
    steps: list[dict],
) -> WorkflowDefinition:
    """Create/replace a definition and its steps atomically; validates each step."""
    for step in steps:
        validate_step(step)
    with transaction.atomic():
        if is_active and (
            WorkflowDefinition.objects.filter(request_type=request_type, is_active=True)
            .exclude(id=definition_id)
            .exists()
        ):
            raise WorkflowError(f"an active workflow for {request_type!r} already exists", 409)
        row = WorkflowDefinition.objects.filter(id=definition_id).first() if definition_id else None
        if row is None:
            row = WorkflowDefinition(request_type=request_type)
        row.request_type = request_type
        row.name = name
        row.is_active = is_active
        row.auto_approve_when_no_step = auto_approve_when_no_step
        row.save()
        row.steps.all().delete()
        for step in steps:
            WorkflowStep.objects.create(
                definition=row,
                order=step["order"],
                name=step["name"],
                condition=step.get("condition") or {},
                approver_type=step["approver_type"],
                approver_ref=step.get("approver_ref", ""),
                fallback_role=step.get("fallback_role", ""),
                rule=step.get("rule", "all_of"),
                min_approvals=step.get("min_approvals", 1),
                on_empty=step.get("on_empty", "block"),
                require_context=step.get("require_context", []),
            )
        return row


def delete_definition(definition_id) -> None:
    WorkflowDefinition.objects.filter(id=definition_id).delete()


def register_default_definitions(specs: list[dict]) -> None:
    """Seed default definitions for request types that have none yet; never overwrites."""
    for spec in specs:
        if WorkflowDefinition.objects.filter(request_type=spec["request_type"]).exists():
            continue
        set_definition(
            None,
            request_type=spec["request_type"],
            name=spec["name"],
            is_active=spec.get("is_active", True),
            auto_approve_when_no_step=spec.get("auto_approve_when_no_step", False),
            steps=spec.get("steps", []),
        )
