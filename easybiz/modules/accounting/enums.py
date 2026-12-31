from enum import StrEnum


class _Choices(StrEnum):
    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        return [(s.value, s.name.replace("_", " ").title()) for s in cls]


class AccountType(_Choices):
    ASSET = "asset"
    LIABILITY = "liability"
    EQUITY = "equity"
    INCOME = "income"
    EXPENSE = "expense"


class ControlType(_Choices):
    """Non-NONE accounts are subledger-controlled: only their subledger may post to them."""

    NONE = "none"
    RECEIVABLE = "receivable"
    PAYABLE = "payable"
    BANK = "bank"
    CASH = "cash"
    TAX = "tax"


class PeriodStatus(_Choices):
    OPEN = "open"
    SOFT_CLOSED = "soft_closed"  # only adjustments/reversals
    HARD_CLOSED = "hard_closed"  # nothing posts


class EntryStatus(_Choices):
    DRAFT = "draft"
    PENDING_APPROVAL = "pending_approval"
    APPROVED = "approved"
    POSTED = "posted"
    REVERSED = "reversed"


class OpenItemStatus(_Choices):
    OPEN = "open"
    PART = "part"
    PAID = "paid"


class ExceptionStatus(_Choices):
    OPEN = "open"
    RESOLVED = "resolved"
    REPLAYED = "replayed"
