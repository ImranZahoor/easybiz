from __future__ import annotations

from uuid import UUID

from django.http import HttpResponse
from ninja import Router

from easybiz.core.api.security import perm
from easybiz.core.workflow import commands, queries
from easybiz.core.workflow.schemas import DefinitionIn, DefinitionOut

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
