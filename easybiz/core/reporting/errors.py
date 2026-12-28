from easybiz.core.errors import DomainError


class ReportingError(DomainError):
    """A report/document could not be rendered (maps to HTTP 500)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, 500)
