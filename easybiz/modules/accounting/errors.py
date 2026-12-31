from easybiz.core.errors import DomainError


class AccountingError(DomainError):
    """An invalid accounting operation (maps to its HTTP status)."""
