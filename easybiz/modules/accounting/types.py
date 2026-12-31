from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from ninja import Schema


class CompanyIn(Schema):
    code: str
    name: str
    base_currency: str = "PKR"


class CompanyOut(Schema):
    id: str
    code: str
    name: str
    base_currency: str
    is_active: bool

    @classmethod
    def of(cls, c) -> "CompanyOut":
        return cls(id=str(c.id), code=c.code, name=c.name, base_currency=c.base_currency, is_active=c.is_active)


class AccountIn(Schema):
    code: str
    name: str
    type: str
    control_type: str = "none"
    parent_id: UUID | None = None
    currency: str = ""
    required_dimensions: list[str] = []


class AccountPatch(Schema):
    name: str | None = None
    control_type: str | None = None
    currency: str | None = None
    required_dimensions: list[str] | None = None
    parent_id: UUID | None = None
    is_active: bool | None = None


class AccountOut(Schema):
    id: str
    code: str
    name: str
    type: str
    control_type: str
    parent_id: str | None
    currency: str
    required_dimensions: list[str]
    is_active: bool

    @classmethod
    def of(cls, a) -> "AccountOut":
        return cls(id=str(a.id), code=a.code, name=a.name, type=a.type, control_type=a.control_type,
                   parent_id=str(a.parent_id) if a.parent_id else None, currency=a.currency,
                   required_dimensions=a.required_dimensions, is_active=a.is_active)


class PeriodIn(Schema):
    fiscal_year: int
    start: date
    end: date


class PeriodStatusIn(Schema):
    status: str


class PeriodOut(Schema):
    id: str
    fiscal_year: int
    start: date
    end: date
    status: str

    @classmethod
    def of(cls, p) -> "PeriodOut":
        return cls(id=str(p.id), fiscal_year=p.fiscal_year, start=p.start, end=p.end, status=p.status)


class JournalLineIn(Schema):
    account_code: str
    debit: Decimal = Decimal(0)
    credit: Decimal = Decimal(0)
    party_id: UUID | None = None
    dimensions: dict = {}
    memo: str = ""


class JournalIn(Schema):
    date: date
    memo: str = ""
    lines: list[JournalLineIn]


class JournalLineOut(Schema):
    account_code: str
    debit: Decimal
    credit: Decimal
    dimensions: dict
    memo: str

    @classmethod
    def of(cls, ln) -> "JournalLineOut":
        return cls(account_code=ln.account.code, debit=ln.debit, credit=ln.credit,
                   dimensions=ln.dimensions, memo=ln.memo)


class JournalOut(Schema):
    id: str
    number: str
    date: date
    status: str
    memo: str
    lines: list[JournalLineOut]

    @classmethod
    def of(cls, e) -> "JournalOut":
        return cls(id=str(e.id), number=e.number, date=e.date, status=e.status, memo=e.memo,
                   lines=[JournalLineOut.of(ln) for ln in e.lines.all()])


class ExceptionOut(Schema):
    id: str
    event: str
    reason: str
    status: str

    @classmethod
    def of(cls, q) -> "ExceptionOut":
        return cls(id=str(q.id), event=q.event, reason=q.reason, status=q.status)
