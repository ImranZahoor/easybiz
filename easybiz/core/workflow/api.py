from __future__ import annotations

from uuid import UUID

from ninja import Router

from easybiz.core.api.security import authenticated, perm
from easybiz.core.workflow import commands, queries, service
from easybiz.core.workflow.schemas import (
    ActIn,
    DefinitionIn,
    DefinitionOut,
    RequestOut,
    RequestTypeOut,
    TaskOut,
)

router = Router()


@router.get("/request-types", auth=perm("core.workflow.manage"), response=list[RequestTypeOut])
def list_request_types(request):
    return service.registered_request_types()


@router.get("/definitions", auth=perm("core.workflow.manage"), response=list[DefinitionOut])
def list_definitions(request):
    return queries.list_definitions()


@router.get("/definitions/{definition_id}", auth=perm("core.workflow.manage"), response=DefinitionOut)
def get_definition(request, definition_id: UUID):
    out = queries.get_definition(definition_id)
    if out is None:
        raise commands.WorkflowError("definition not found", 404)
    return out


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
    return 201, queries.get_definition(row.id)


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
    return queries.get_definition(row.id)


@router.delete("/definitions/{definition_id}", auth=perm("core.workflow.manage"), response={204: None})
def delete_definition(request, definition_id: UUID):
    commands.delete_definition(definition_id)
    return 204, None


@router.get("/my-tasks", auth=authenticated, response=list[TaskOut])
def my_tasks(request, request_type: str | None = None):
    return queries.my_tasks(request.auth.id, request_type)


@router.post("/tasks/{task_id}/act", auth=authenticated, response=RequestOut)
def act_on_task(request, task_id: UUID, data: ActIn):
    req = service.act(
        task_id, request.auth.id, data.decision, comment=data.comment, delegate_to=data.delegate_to
    )
    return queries.request_out(req)


@router.get("/requests/{request_id}", auth=authenticated, response=RequestOut)
def get_request(request, request_id: UUID):
    out = queries.request_for_viewer(request_id, request.auth.id)
    if out is None:
        raise commands.WorkflowError("request not found", 404)
    return out
