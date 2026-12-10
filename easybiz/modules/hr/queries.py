from uuid import UUID

from easybiz.modules.hr.models import Position


def list_positions() -> list[Position]:
    return list(Position.objects.order_by("title"))


def get_position(position_id: UUID) -> Position | None:
    return Position.objects.filter(id=position_id).first()


def position_code_exists(code: str) -> bool:
    return Position.objects.filter(code=code).exists()
