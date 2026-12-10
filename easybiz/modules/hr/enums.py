from enum import StrEnum


class EmployeeStatus(StrEnum):
    """Lifecycle status of an employee record (slice 1: active/terminated only)."""

    ACTIVE = "active"
    TERMINATED = "terminated"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.title()) for s in cls]
