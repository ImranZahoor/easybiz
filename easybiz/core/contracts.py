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


@runtime_checkable
class LeaveProvider(Protocol):
    """Approved unpaid-leave days and calendar working-days for payroll LOP (provided by HR)."""

    __contract_version__: str = "1.0.0"

    def unpaid_leave_days(self, employee_id: UUID, start: date, end: date) -> Decimal: ...

    def working_days(self, start: date, end: date) -> Decimal: ...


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
    grade: str | None = None
    worker_type: str = "permanent"
    work_province: str = ""
    contractor_id: UUID | None = None


@dataclass(frozen=True)
class BankAccountInfo:
    """A read-only approved bank account, shared via EmployeePayDetails."""

    id: UUID
    bank_name: str
    account_title: str
    account_number: str
    iban: str
    is_primary: bool


@dataclass(frozen=True)
class PayDetails:
    """An employee's pay-sensitive identifiers for authorized payroll use."""

    employee_id: UUID
    national_id: str
    accounts: list[BankAccountInfo]


@runtime_checkable
class EmployeePayDetails(Protocol):
    """Pay-sensitive employee data (national ID + approved accounts), provided by HR."""

    __contract_version__: str = "1.0.0"

    def get(self, employee_id: UUID) -> PayDetails | None: ...


@runtime_checkable
class EmployeeProvider(Protocol):
    """Lookup and listing of employees (provided by HR)."""

    __contract_version__: str = "1.2.0"

    def get(self, employee_id: UUID) -> EmployeeInfo | None: ...

    def find_by_user(self, user_id: UUID) -> EmployeeInfo | None: ...

    def list_active(self, on: date, org_unit_id: UUID | None = None) -> list[EmployeeInfo]: ...

    def manager_chain(self, user_id: UUID, levels: int) -> list[UUID]: ...


@runtime_checkable
class WorkflowHandler(Protocol):
    """A module's synchronous callback for the outcome of one of its approval requests."""

    def on_approved(self, request) -> None: ...

    def on_rejected(self, request) -> None: ...


@runtime_checkable
class DemoGreeter(Protocol):
    """A trivial extension-point contract: contribute a greeting (hosted by the demo module)."""

    __contract_version__: str = "1.0.0"

    def greet(self) -> str: ...


@dataclass(frozen=True)
class DeliveryResult:
    """Outcome of a notification channel delivery attempt."""

    ok: bool
    error: str | None = None


@runtime_checkable
class NotificationChannel(Protocol):
    """A notification delivery channel (in-app, email, …), contributed to `core.notification_channels`."""

    __contract_version__: str = "1.0.0"

    key: str

    def deliver(
        self, *, target: str, subject: str, body: str, data: dict, html: str = ""
    ) -> DeliveryResult: ...


@dataclass(frozen=True)
class LeaveCheck:
    """A leave request/approval snapshot to validate, shared via LeaveValidator."""

    employee_id: UUID
    employee_user_id: UUID | None
    leave_type_code: str
    start_date: date
    end_date: date
    working_days: Decimal
    phase: str
    actor_id: UUID | None


@runtime_checkable
class LeaveValidator(Protocol):
    """Validate a leave request/approval (hosted by the HR module)."""

    __contract_version__: str = "1.0.0"

    def validate(self, check: LeaveCheck) -> list[str]: ...
