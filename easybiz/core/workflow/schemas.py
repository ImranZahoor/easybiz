from __future__ import annotations

from uuid import UUID

from ninja import Schema


class StepIn(Schema):
    order: int
    name: str
    condition: dict = {}
    approver_type: str
    approver_ref: str = ""
    fallback_role: str = ""
    rule: str = "all_of"
    min_approvals: int = 1
    on_empty: str = "block"
    require_context: list[str] = []


class DefinitionIn(Schema):
    request_type: str
    name: str
    is_active: bool = True
    auto_approve_when_no_step: bool = False
    steps: list[StepIn] = []


class StepOut(Schema):
    id: str
    order: int
    name: str
    condition: dict
    approver_type: str
    approver_ref: str
    fallback_role: str
    rule: str
    min_approvals: int
    on_empty: str
    require_context: list[str]


class DefinitionOut(Schema):
    id: str
    request_type: str
    name: str
    is_active: bool
    auto_approve_when_no_step: bool
    steps: list[StepOut]


class RequestTypeOut(Schema):
    request_type: str
    context_keys: list[str]


class TaskOut(Schema):
    id: str
    request_id: str
    request_number: str
    request_type: str
    entity_type: str
    entity_id: str
    context: dict
    step_name: str
    status: str


class ActIn(Schema):
    decision: str
    comment: str = ""
    delegate_to: UUID | None = None


class RequestTaskOut(Schema):
    id: str
    step_order: int
    step_name: str
    assignee_id: str
    status: str


class RequestOut(Schema):
    id: str
    number: str
    request_type: str
    entity_type: str
    entity_id: str
    context: dict
    status: str
    current_order: int | None
    tasks: list[RequestTaskOut]
