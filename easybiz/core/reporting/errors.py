from easybiz.core.errors import DomainError


class ReportingError(DomainError):
    """A reporting failure. Defaults to HTTP 500 (render failure); pass a status for dataset
    resolution/permission/validation errors (404 / 403 / 422)."""

    def __init__(self, message: str, status: int = 500) -> None:
        super().__init__(message, status)
