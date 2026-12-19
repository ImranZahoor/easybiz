from __future__ import annotations

from uuid import UUID

from ninja import Schema


class StepIn(Schema):
    order: int
    name: str
    condition: dict = {}
    approver_type: str
    approver_ref: str = ""
    rule: str = "all_of"
    min_approvals: int = 1
    on_empty: str = "block"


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
    rule: str
    min_approvals: int
    on_empty: str


class DefinitionOut(Schema):
    id: str
    request_type: str
    name: str
    is_active: bool
    auto_approve_when_no_step: bool
    steps: list[StepOut]
