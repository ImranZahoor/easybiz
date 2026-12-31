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
class WorkedTimeProvider(Protocol):
    """Worked time derived from attendance punches, for a date range (provided by Attendance)."""

    __contract_version__: str = "1.2.0"

    def worked_days(self, employee_id: UUID, start: date, end: date) -> Decimal: ...

    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...

    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...

    def approved_overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...

    def late_count(self, employee_id: UUID, start: date, end: date) -> int: ...

    def unpaid_absence_days(self, employee_id: UUID, start: date, end: date) -> Decimal: ...


@runtime_checkable
class IngestAdaptor(Protocol):
    """Translates a device/vendor raw payload into normalized punch dicts (attendance adaptors)."""

    __contract_version__: str = "1.0.0"

    def normalize(self, raw_payload: dict) -> list[dict]: ...


@runtime_checkable
class CalendarProvider(Protocol):
    """Per-date work-calendar classification for a single date (provided by HR)."""

    __contract_version__: str = "1.0.0"

    def is_weekend(self, d: date) -> bool: ...

    def is_holiday(self, d: date) -> bool: ...

    def approved_leave_on(self, employee_id: UUID, d: date) -> str | None: ...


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


@runtime_checkable
class PieceworkProvider(Protocol):
    """Piece-rate pay and captured worked hours for a date range (provided by Piecework)."""

    __contract_version__: str = "1.2.0"

    def piece_pay(self, employee_id: UUID, start: date, end: date) -> Decimal: ...
    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...
    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...
    def idle_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...


@dataclass(frozen=True)
class ProducedLine:
    """One produced quantity for an operation on a day, net of rejections (provided by Production)."""

    operation_code: str
    work_date: date
    quantity: Decimal


@runtime_checkable
class ProductionProvider(Protocol):
    """Shop-floor facts — accepted output + worked hours — for pay derivation (provided by Production)."""

    __contract_version__: str = "1.0.0"

    def accepted_production(self, employee_id: UUID, start: date, end: date) -> list[ProducedLine]: ...
    def team_production(self, org_unit_id: UUID, start: date, end: date) -> list[ProducedLine]: ...
    def worked_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...
    def overtime_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...
    def idle_hours(self, employee_id: UUID, start: date, end: date) -> Decimal: ...


@runtime_checkable
class LedgerPosting(Protocol):
    """Post a balanced journal from a domain event/payload (provided by accounting).

    Returns the posted entry's number, or None when the attempt was parked in the exception queue
    (no partial write). At-least-once callers pass payload["idempotency_key"] to make it replay-once.
    """

    __contract_version__: str = "1.0.0"

    def post(self, event: str, payload: dict, *, actor_id: UUID) -> str | None: ...


# --- Stubs declared now, implemented with their owning phase (tax/receivables/budgeting/treasury). ---


@runtime_checkable
class TaxCalculator(Protocol):
    """Tax lines + accounts for a taxable amount (provided by tax)."""

    __contract_version__: str = "1.0.0"

    def tax_lines(self, company_id: UUID, party_status: str, item_code: str, place: str,
                  on: date, amount: Decimal) -> list[dict]: ...


@runtime_checkable
class CreditCheck(Protocol):
    """Credit decision for a party taking on more exposure (provided by receivables)."""

    __contract_version__: str = "1.0.0"

    def check(self, party_id: UUID, amount: Decimal) -> str: ...  # "allow" | "warn" | "block"


@runtime_checkable
class BudgetCheck(Protocol):
    """Remaining budget for an account + dimensions (provided by budgeting)."""

    __contract_version__: str = "1.0.0"

    def available(self, account_code: str, dimensions: dict, amount: Decimal) -> Decimal: ...


@runtime_checkable
class PaymentStatus(Protocol):
    """Settlement state of a document (provided by treasury, shared)."""

    __contract_version__: str = "1.0.0"

    def status(self, document_ref: str) -> str: ...  # "paid" | "part" | "open"


@runtime_checkable
class EInvoiceProvider(Protocol):
    """Validate/submit an invoice to the tax authority via a licensed integrator (provided by tax)."""

    __contract_version__: str = "1.0.0"

    def submit(self, invoice: dict) -> dict: ...
