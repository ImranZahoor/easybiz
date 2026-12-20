import uuid

from django.db import models
from django.db.models import Q

from easybiz.core.workflow.enums import (
    ApproverType,
    OnEmpty,
    RequestStatus,
    StepRule,
    TaskStatus,
)


class WorkflowDefinition(models.Model):
    """A tenant's approval workflow for one request type."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    request_type = models.CharField(max_length=80)
    name = models.CharField(max_length=140)
    is_active = models.BooleanField(default=True)
    auto_approve_when_no_step = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "wf_definition"
        constraints = [
            models.UniqueConstraint(
                fields=["request_type"],
                condition=Q(is_active=True),
                name="wf_one_active_per_type",
            )
        ]


class WorkflowStep(models.Model):
    """One ordered approval step in a definition."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    definition = models.ForeignKey(
        WorkflowDefinition, on_delete=models.CASCADE, related_name="steps"
    )
    order = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=140)
    condition = models.JSONField(default=dict, blank=True)
    approver_type = models.CharField(max_length=20, choices=ApproverType.choices())
    approver_ref = models.CharField(max_length=140, blank=True, default="")
    fallback_role = models.CharField(max_length=140, blank=True, default="")
    rule = models.CharField(max_length=10, choices=StepRule.choices(), default=StepRule.ALL_OF.value)
    min_approvals = models.PositiveSmallIntegerField(default=1)
    on_empty = models.CharField(max_length=10, choices=OnEmpty.choices(), default=OnEmpty.BLOCK.value)
    require_context = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = "wf_step"
        ordering = ["order"]


class ApprovalRequest(models.Model):
    """An instance of an approvable action moving through a workflow."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    number = models.CharField(max_length=160, blank=True, default="")
    request_type = models.CharField(max_length=80)
    entity_type = models.CharField(max_length=80)
    entity_id = models.UUIDField()
    submitted_by = models.UUIDField(null=True, blank=True)
    context = models.JSONField(default=dict, blank=True)
    status = models.CharField(
        max_length=10, choices=RequestStatus.choices(), default=RequestStatus.PENDING.value
    )
    current_order = models.PositiveSmallIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "wf_request"
        indexes = [models.Index(fields=["request_type", "status"])]


class ApprovalTask(models.Model):
    """One approver's task within a step of a request."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    request = models.ForeignKey(ApprovalRequest, on_delete=models.CASCADE, related_name="tasks")
    step_order = models.PositiveSmallIntegerField()
    step_name = models.CharField(max_length=140)
    assignee_id = models.UUIDField()
    status = models.CharField(
        max_length=10, choices=TaskStatus.choices(), default=TaskStatus.PENDING.value
    )
    acted_by = models.UUIDField(null=True, blank=True)
    acted_at = models.DateTimeField(null=True, blank=True)
    comment = models.CharField(max_length=500, blank=True, default="")
    delegated_to = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "wf_task"
        indexes = [models.Index(fields=["assignee_id", "status"])]
