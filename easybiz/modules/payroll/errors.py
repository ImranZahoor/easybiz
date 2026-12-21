from easybiz.core.errors import DomainError


class PayrollError(DomainError):
    """A payroll domain-rule violation (maps to its HTTP status via the API handler)."""

    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message, status)
