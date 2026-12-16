import enum


class FileStatus(enum.StrEnum):
    AVAILABLE = "available"
    DELETED = "deleted"

    @classmethod
    def choices(cls):
        return [(m.value, m.value) for m in cls]
