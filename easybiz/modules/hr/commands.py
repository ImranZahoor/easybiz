from uuid import UUID

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.modules.hr import queries
from easybiz.modules.hr.models import Position


class HrError(DomainError):
    """An HR domain-rule violation (maps to its HTTP status via the API handler)."""


def create_position(
    title: str,
    grade: str | None = None,
    *,
    code: str | None = None,
    description: str = "",
    actor_id: UUID,
) -> Position:
    """Create a position; `code`, if given, must be unique."""
    if code and queries.position_code_exists(code):
        raise HrError(f"position code {code!r} already exists", 409)
    position = Position.objects.create(title=title, code=code, grade=grade, description=description)
    audit.record(actor_id, "hr.position.created", entity="position", entity_id=str(position.id))
    return position


def update_position(position_id: UUID, changes: dict, actor_id: UUID) -> Position:
    """Edit a position; only keys present in `changes` are touched."""
    position = queries.get_position(position_id)
    if position is None:
        raise HrError("position not found", 404)
    code = changes.get("code")
    if code and code != position.code and queries.position_code_exists(code):
        raise HrError(f"position code {code!r} already exists", 409)
    fields = [f for f in ("title", "code", "grade", "description", "is_active") if f in changes]
    for field in fields:
        setattr(position, field, changes[field])
    if fields:
        position.save(update_fields=fields)
    audit.record(actor_id, "hr.position.updated", entity="position", entity_id=str(position.id))
    return position
