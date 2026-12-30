from __future__ import annotations

from datetime import date
from decimal import Decimal

from ninja import Schema


class OperationIn(Schema):
    code: str
    name: str
    rate: str
    effective_from: date
    unit: str = "piece"
    pieces_per_unit: str = "1"


class OperationPatch(Schema):
    name: str | None = None
    rate: str | None = None
    is_active: bool | None = None
    unit: str | None = None
    pieces_per_unit: str | None = None


class OperationOut(Schema):
    id: str
    code: str
    name: str
    rate: str
    effective_from: str
    is_active: bool
    unit: str
    pieces_per_unit: str

    @classmethod
    def of(cls, o) -> OperationOut:
        return cls(id=str(o.id), code=o.code, name=o.name, rate=str(o.rate),
                   effective_from=o.effective_from.isoformat(), is_active=o.is_active,
                   unit=o.unit, pieces_per_unit=str(o.pieces_per_unit))


class ProductionIn(Schema):
    employee_id: str
    operation_code: str
    quantity: str
    work_date: date
    source_key: str | None = None  # idempotency key: a replayed key returns the existing row (retry/ingest safe)


class ProductionOut(Schema):
    id: str
    employee_id: str
    operation_code: str
    quantity: str
    work_date: str

    @classmethod
    def of(cls, e) -> ProductionOut:
        return cls(id=str(e.id), employee_id=str(e.employee_id), operation_code=e.operation_code,
                   quantity=str(e.quantity), work_date=e.work_date.isoformat())


class WorkedHoursIn(Schema):
    employee_id: str
    work_date: date
    hours: str
    overtime_hours: str = "0"
    idle_hours: str = "0"
    source_key: str | None = None  # idempotency key: a replayed key returns the existing row


class WorkedHoursOut(Schema):
    id: str
    employee_id: str
    work_date: str
    hours: str
    overtime_hours: str
    idle_hours: str

    @classmethod
    def of(cls, e) -> WorkedHoursOut:
        q = Decimal("0.01")  # normalize to the field's 2dp so create and GET agree
        return cls(id=str(e.id), employee_id=str(e.employee_id), work_date=e.work_date.isoformat(),
                   hours=str(Decimal(e.hours).quantize(q)), overtime_hours=str(Decimal(e.overtime_hours).quantize(q)),
                   idle_hours=str(Decimal(e.idle_hours).quantize(q)))


class RejectionIn(Schema):
    employee_id: str
    operation_code: str
    quantity: str
    work_date: date
    reason: str = ""
    source_key: str | None = None  # idempotency key: a replayed key returns the existing row


class RejectionOut(Schema):
    id: str
    employee_id: str
    operation_code: str
    quantity: str
    work_date: str
    reason: str

    @classmethod
    def of(cls, e) -> RejectionOut:
        return cls(id=str(e.id), employee_id=str(e.employee_id), operation_code=e.operation_code,
                   quantity=str(e.quantity), work_date=e.work_date.isoformat(), reason=e.reason)


class PieceTeamMemberIn(Schema):
    employee_id: str
    effective_from: date


class PieceTeamMemberEnd(Schema):
    effective_to: date


class PieceTeamMemberOut(Schema):
    id: str
    employee_id: str
    effective_from: str
    effective_to: str | None

    @classmethod
    def of(cls, m) -> PieceTeamMemberOut:
        return cls(id=str(m.id), employee_id=str(m.employee_id), effective_from=m.effective_from.isoformat(),
                   effective_to=m.effective_to.isoformat() if m.effective_to else None)


class PieceTeamIn(Schema):
    code: str
    name: str
    allocation_method: str = "equal"


class PieceTeamPatch(Schema):
    name: str | None = None
    allocation_method: str | None = None
    is_active: bool | None = None


class PieceTeamOut(Schema):
    id: str
    code: str
    name: str
    allocation_method: str
    is_active: bool
    members: list[PieceTeamMemberOut]

    @classmethod
    def of(cls, t) -> PieceTeamOut:
        return cls(id=str(t.id), code=t.code, name=t.name, allocation_method=t.allocation_method,
                   is_active=t.is_active, members=[PieceTeamMemberOut.of(m) for m in t.members.all()])


class PieceTeamProductionIn(Schema):
    team_id: str
    operation_code: str
    quantity: str
    work_date: date
    source_key: str | None = None


class PieceTeamProductionOut(Schema):
    id: str
    team_id: str
    operation_code: str
    quantity: str
    work_date: str

    @classmethod
    def of(cls, e) -> PieceTeamProductionOut:
        return cls(id=str(e.id), team_id=str(e.team_id), operation_code=e.operation_code,
                   quantity=str(e.quantity), work_date=e.work_date.isoformat())
