from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Protocol, runtime_checkable
from uuid import UUID


@runtime_checkable
class AttendanceProvider(Protocol):
    """Approved working hours for a user in a date range (provided by Timesheets)."""

    __contract_version__: str = "1.0.0"

    def approved_hours(self, user_id: UUID, start: date, end: date) -> Decimal: ...


@dataclass(frozen=True)
class EmployeeInfo:
    """A read-only snapshot of an employee, shared across modules via EmployeeProvider."""

    id: UUID
    number: str
    full_name: str
    email: str | None
    user_id: UUID | None
    org_unit_id: UUID | None
    status: str
    hire_date: date
    termination_date: date | None


@runtime_checkable
class EmployeeProvider(Protocol):
    """Lookup and listing of employees (provided by HR)."""

    __contract_version__: str = "1.0.0"

    def get(self, employee_id: UUID) -> EmployeeInfo | None: ...

    def find_by_user(self, user_id: UUID) -> EmployeeInfo | None: ...

    def list_active(self, on: date, org_unit_id: UUID | None = None) -> list[EmployeeInfo]: ...


@runtime_checkable
class DemoGreeter(Protocol):
    """A trivial extension-point contract: contribute a greeting (hosted by the demo module)."""

    __contract_version__: str = "1.0.0"

    def greet(self) -> str: ...
