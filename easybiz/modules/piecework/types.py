from __future__ import annotations

from datetime import date
from decimal import Decimal

from ninja import Schema


class OperationIn(Schema):
    code: str
    name: str
    rate: str
    effective_from: date


class OperationPatch(Schema):
    name: str | None = None
    rate: str | None = None
    is_active: bool | None = None


class OperationOut(Schema):
    id: str
    code: str
    name: str
    rate: str
    effective_from: str
    is_active: bool

    @classmethod
    def of(cls, o) -> OperationOut:
        return cls(id=str(o.id), code=o.code, name=o.name, rate=str(o.rate),
                   effective_from=o.effective_from.isoformat(), is_active=o.is_active)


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
    source_key: str | None = None  # idempotency key: a replayed key returns the existing row


class WorkedHoursOut(Schema):
    id: str
    employee_id: str
    work_date: str
    hours: str
    overtime_hours: str

    @classmethod
    def of(cls, e) -> WorkedHoursOut:
        q = Decimal("0.01")  # normalize to the field's 2dp so create and GET agree
        return cls(id=str(e.id), employee_id=str(e.employee_id), work_date=e.work_date.isoformat(),
                   hours=str(Decimal(e.hours).quantize(q)), overtime_hours=str(Decimal(e.overtime_hours).quantize(q)))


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
