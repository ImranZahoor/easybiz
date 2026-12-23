from enum import StrEnum


class _Choices(StrEnum):
    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(s.value, s.name.replace("_", " ").title()) for s in cls]


class DeviceKind(_Choices):
    """What kind of capture device a punch came from."""

    BARCODE = "barcode"
    BIOMETRIC = "biometric"
    API = "api"
    OTHER = "other"


class PunchDirection(_Choices):
    """Whether a punch is a clock-in, clock-out, or undetermined."""

    IN = "in"
    OUT = "out"
    UNKNOWN = "unknown"


class DayStatus(_Choices):
    """Classification of an employee's attendance day."""

    PRESENT = "present"
    PARTIAL = "partial"
    ABSENT = "absent"
    WEEKEND = "weekend"
    HOLIDAY = "holiday"
    LEAVE = "leave"


class DaySource(_Choices):
    """How an attendance day's values were produced."""

    DEVICE = "device"
    MANUAL = "manual"
    REGULARIZED = "regularized"


class RegularizationStatus(_Choices):
    """Lifecycle of an attendance regularization request."""

    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class OvertimeStatus(_Choices):
    """Approval state of a day's overtime."""

    NONE = "none"        # no OT, or employee not eligible — never payable
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
