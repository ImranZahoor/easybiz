import enum


class DeliveryStatus(enum.StrEnum):
    PENDING = "pending"
    SCHEDULED = "scheduled"
    SENT = "sent"
    FAILED = "failed"
    DEAD = "dead"

    @classmethod
    def choices(cls):
        return [(m.value, m.value) for m in cls]


class DigestCadence(enum.StrEnum):
    IMMEDIATE = "immediate"
    HOURLY = "hourly"
    DAILY = "daily"

    @classmethod
    def choices(cls):
        return [(m.value, m.value) for m in cls]
