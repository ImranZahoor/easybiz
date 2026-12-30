from __future__ import annotations

from datetime import date

from ninja import Schema


class RateIn(Schema):
    operation_code: str
    rate: str
    effective_from: date


class RatePatch(Schema):
    rate: str


class RateOut(Schema):
    id: str
    operation_code: str
    rate: str
    effective_from: str

    @classmethod
    def of(cls, r) -> RateOut:
        return cls(id=str(r.id), operation_code=r.operation_code, rate=str(r.rate),
                   effective_from=r.effective_from.isoformat())


class LineSplitIn(Schema):
    org_unit_id: str
    allocation_method: str = "equal"


class LineSplitOut(Schema):
    id: str
    org_unit_id: str
    allocation_method: str

    @classmethod
    def of(cls, s) -> LineSplitOut:
        return cls(id=str(s.id), org_unit_id=str(s.org_unit_id), allocation_method=s.allocation_method)
