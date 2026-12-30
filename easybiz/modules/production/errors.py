from easybiz.core.errors import DomainError


class ProductionError(DomainError):
    """A production domain-rule violation (maps to its HTTP status via the API handler)."""
