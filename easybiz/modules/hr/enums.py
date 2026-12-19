from enum import StrEnum


class EmployeeStatus(StrEnum):
    """Lifecycle status of an employee record (slice 1: active/terminated only)."""

    ACTIVE = "active"
    TERMINATED = "terminated"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.title()) for s in cls]


class WorkerType(StrEnum):
    """Pay-model class of a worker (selects how payroll pays them)."""

    PERMANENT = "permanent"
    CONTRACTOR = "contractor"
    PIECE_RATE = "piece_rate"
    DAILY_WAGE = "daily_wage"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(w.value, w.name.title()) for w in cls]


class EmploymentEventKind(StrEnum):
    """Kind of employment-history event recorded against an employee."""

    HIRED = "hired"
    TRANSFERRED = "transferred"
    PROMOTED = "promoted"
    STATUS_CHANGED = "status_changed"
    TERMINATED = "terminated"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(k.value, k.name.title()) for k in cls]


class ContractKind(StrEnum):
    """Type of employment contract."""

    PERMANENT = "permanent"
    FIXED_TERM = "fixed_term"
    CONTRACTOR = "contractor"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(k.value, k.name.title()) for k in cls]


class CustomFieldKind(StrEnum):
    """Value type a registered custom field holds."""

    STRING = "string"
    NUMBER = "number"
    BOOLEAN = "boolean"
    DATE = "date"
    ENUM = "enum"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(k.value, k.name.title()) for k in cls]


class LeaveStatus(StrEnum):
    """Lifecycle status of a leave request."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.title()) for s in cls]


class ChecklistTrigger(StrEnum):
    """Lifecycle event that spawns runs from a checklist template."""

    ONBOARDING = "onboarding"
    OFFBOARDING = "offboarding"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(t.value, t.name.title()) for t in cls]


class ChecklistRunStatus(StrEnum):
    """Completion status of a checklist run."""

    OPEN = "open"
    DONE = "done"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.title()) for s in cls]


class ChecklistItemStatus(StrEnum):
    """Completion status of a checklist run's item."""

    PENDING = "pending"
    DONE = "done"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.title()) for s in cls]


class CaseKind(StrEnum):
    """Category of an HR case."""

    GRIEVANCE = "grievance"
    DISCIPLINARY = "disciplinary"
    OTHER = "other"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(k.value, k.name.title()) for k in cls]


class CaseStatus(StrEnum):
    """Lifecycle status of an HR case."""

    OPEN = "open"
    CLOSED = "closed"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.title()) for s in cls]


class AccrualPeriod(StrEnum):
    """How often a leave type's balance accrues."""

    NONE = "none"
    MONTHLY = "monthly"
    ANNUAL = "annual"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(p.value, p.name.title()) for p in cls]
