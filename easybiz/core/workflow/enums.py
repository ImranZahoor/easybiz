from enum import StrEnum


class RequestStatus(StrEnum):
    """Lifecycle status of an approval request."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    RETURNED = "returned"
    CANCELLED = "cancelled"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(s.value, s.name.title()) for s in cls]


class TaskStatus(StrEnum):
    """Lifecycle status of an approval task."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    RETURNED = "returned"
    SKIPPED = "skipped"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(s.value, s.name.title()) for s in cls]


class ApproverType(StrEnum):
    """How a step names its approvers."""

    ROLE = "role"
    USER = "user"
    EMPLOYEE_MANAGER = "employee_manager"
    ORG_MANAGER = "org_manager"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(a.value, a.name.title()) for a in cls]


class StepRule(StrEnum):
    """Whether a step needs any or all of its approvers."""

    ANY_OF = "any_of"
    ALL_OF = "all_of"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(r.value, r.name.title()) for r in cls]


class OnEmpty(StrEnum):
    """What a step does when it resolves to no eligible approver."""

    BLOCK = "block"
    SKIP = "skip"

    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(o.value, o.name.title()) for o in cls]


class Decision(StrEnum):
    """An approver's action on a task."""

    APPROVE = "approve"
    REJECT = "reject"
    RETURN = "return"
    DELEGATE = "delegate"
