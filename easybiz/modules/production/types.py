from __future__ import annotations

from datetime import date
from decimal import Decimal

from ninja import Schema

_Q = Decimal("0.01")


class OperationIn(Schema):
    code: str
    name: str
    unit: str = "piece"
    pieces_per_unit: str = "1"


class OperationPatch(Schema):
    name: str | None = None
    unit: str | None = None
    pieces_per_unit: str | None = None
    is_active: bool | None = None


class OperationOut(Schema):
    id: str
    code: str
    name: str
    unit: str
    pieces_per_unit: str
    is_active: bool

    @classmethod
    def of(cls, o) -> OperationOut:
        return cls(id=str(o.id), code=o.code, name=o.name, unit=o.unit,
                   pieces_per_unit=str(o.pieces_per_unit), is_active=o.is_active)


class ProductionIn(Schema):
    employee_id: str
    operation_code: str
    quantity: str
    work_date: date
    source_key: str | None = None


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


class TeamProductionIn(Schema):
    org_unit_id: str
    operation_code: str
    quantity: str
    work_date: date
    source_key: str | None = None


class TeamProductionOut(Schema):
    id: str
    org_unit_id: str
    operation_code: str
    quantity: str
    work_date: str

    @classmethod
    def of(cls, e) -> TeamProductionOut:
        return cls(id=str(e.id), org_unit_id=str(e.org_unit_id), operation_code=e.operation_code,
                   quantity=str(e.quantity), work_date=e.work_date.isoformat())


class TeamRejectionIn(Schema):
    org_unit_id: str
    operation_code: str
    quantity: str
    work_date: date
    reason: str = ""
    source_key: str | None = None


class TeamRejectionOut(Schema):
    id: str
    org_unit_id: str
    operation_code: str
    quantity: str
    work_date: str
    reason: str

    @classmethod
    def of(cls, e) -> TeamRejectionOut:
        return cls(id=str(e.id), org_unit_id=str(e.org_unit_id), operation_code=e.operation_code,
                   quantity=str(e.quantity), work_date=e.work_date.isoformat(), reason=e.reason)


class RejectionIn(Schema):
    employee_id: str
    operation_code: str
    quantity: str
    work_date: date
    reason: str = ""
    source_key: str | None = None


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


class WorkedHoursIn(Schema):
    employee_id: str
    work_date: date
    hours: str
    overtime_hours: str = "0"
    idle_hours: str = "0"
    source_key: str | None = None


class WorkedHoursOut(Schema):
    id: str
    employee_id: str
    work_date: str
    hours: str
    overtime_hours: str
    idle_hours: str

    @classmethod
    def of(cls, e) -> WorkedHoursOut:
        return cls(id=str(e.id), employee_id=str(e.employee_id), work_date=e.work_date.isoformat(),
                   hours=str(Decimal(e.hours).quantize(_Q)), overtime_hours=str(Decimal(e.overtime_hours).quantize(_Q)),
                   idle_hours=str(Decimal(e.idle_hours).quantize(_Q)))
