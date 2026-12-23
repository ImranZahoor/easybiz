from __future__ import annotations

from datetime import datetime

from ninja import Schema

from easybiz.modules.attendance.enums import PunchDirection


class PunchIn(Schema):
    employee_ref: str
    punched_at: datetime
    direction: str = PunchDirection.UNKNOWN.value
    source_key: str
    raw: dict = {}
