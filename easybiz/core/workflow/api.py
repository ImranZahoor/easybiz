from __future__ import annotations

from uuid import UUID

from django.http import HttpResponse
from ninja import Router

from easybiz.core.api.security import authenticated, perm
from easybiz.core.workflow import commands, queries, service
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.core.workflow.schemas import (
    ActIn,
    DefinitionIn,
    DefinitionOut,
    RequestOut,
    TaskOut,
)

router = Router()


def _out(definition_id) -> dict:
    return queries.get_definition(definition_id)


@router.get("/definitions", auth=perm("core.workflow.manage"), response=list[DefinitionOut])
def list_definitions(request):
    return queries.list_definitions()


@router.post("/definitions", auth=perm("core.workflow.manage"), response={201: DefinitionOut})
def create_definition(request, data: DefinitionIn):
    row = commands.set_definition(
        None,
        request_type=data.request_type,
        name=data.name,
        is_active=data.is_active,
        auto_approve_when_no_step=data.auto_approve_when_no_step,
        steps=[s.model_dump() for s in data.steps],
    )
    return 201, _out(row.id)


@router.put("/definitions/{definition_id}", auth=perm("core.workflow.manage"), response=DefinitionOut)
def update_definition(request, definition_id: UUID, data: DefinitionIn):
    row = commands.set_definition(
        definition_id,
        request_type=data.request_type,
        name=data.name,
        is_active=data.is_active,
        auto_approve_when_no_step=data.auto_approve_when_no_step,
        steps=[s.model_dump() for s in data.steps],
    )
    return _out(row.id)


@router.delete("/definitions/{definition_id}", auth=perm("core.workflow.manage"), response={204: None})
def delete_definition(request, definition_id: UUID):
    commands.delete_definition(definition_id)
    return 204, None


def _task_out(task) -> dict:
    return {
        "id": str(task.id),
        "request_id": str(task.request_id),
        "request_number": task.request.number,
        "request_type": task.request.request_type,
        "step_name": task.step_name,
        "status": task.status,
    }


@router.get("/my-tasks", auth=authenticated, response=list[TaskOut])
def my_tasks(request):
    return [_task_out(t) for t in service.my_tasks(request.auth.id)]


@router.post("/tasks/{task_id}/act", auth=authenticated, response=RequestOut)
def act_on_task(request, task_id: UUID, data: ActIn):
    req = service.act(
        task_id, request.auth.id, data.decision, comment=data.comment, delegate_to=data.delegate_to
    )
    return _request_out(req)


def _request_out(req) -> dict:
    return {
        "id": str(req.id),
        "number": req.number,
        "request_type": req.request_type,
        "entity_type": req.entity_type,
        "entity_id": str(req.entity_id),
        "status": req.status,
        "current_order": req.current_order,
        "tasks": [
            {
                "id": str(t.id),
                "step_order": t.step_order,
                "step_name": t.step_name,
                "assignee_id": str(t.assignee_id),
                "status": t.status,
            }
            for t in req.tasks.all()
        ],
    }


@router.get("/requests/{request_id}", auth=authenticated, response=RequestOut)
def get_request(request, request_id: UUID):
    req = ApprovalRequest.objects.filter(id=request_id).first()
    visible = req is not None and (
        req.submitted_by == request.auth.id
        or req.tasks.filter(assignee_id=request.auth.id).exists()
    )
    if not visible:
        raise commands.WorkflowError("request not found", 404)
    return _request_out(req)
