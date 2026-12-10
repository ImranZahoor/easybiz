from __future__ import annotations

from ninja import Schema

# --- Positions ----------------------------------------------------------------


class PositionIn(Schema):
    """Create-position request body; `code` is optional but must be unique when given."""

    title: str
    code: str | None = None
    grade: str | None = None
    description: str = ""


class PositionPatch(Schema):
    """Edit-position request body; an omitted field leaves the existing value unchanged."""

    title: str | None = None
    code: str | None = None
    grade: str | None = None
    description: str | None = None
    is_active: bool | None = None


class PositionOut(Schema):
    id: str
    code: str | None
    title: str
    grade: str | None
    description: str
    is_active: bool
    created_at: str

    @classmethod
    def of(cls, position) -> PositionOut:
        return cls(
            id=str(position.id),
            code=position.code,
            title=position.title,
            grade=position.grade,
            description=position.description,
            is_active=position.is_active,
            created_at=position.created_at.isoformat(),
        )
