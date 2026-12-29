from easybiz.core.errors import DomainError


class PieceworkError(DomainError):
    """A piecework domain-rule violation (maps to its HTTP status via the API handler)."""
