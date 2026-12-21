from enum import StrEnum


class _Choices(StrEnum):
    @classmethod
    def choices(cls) -> list[tuple[str, str]]:
        """Pairs for a Django model field's ``choices=`` (value, human label)."""
        return [(s.value, s.name.replace("_", " ").title()) for s in cls]


class ComponentKind(_Choices):
    """What a pay component is on the payslip."""

    EARNING = "earning"
    DEDUCTION = "deduction"
    EMPLOYER_CONTRIBUTION = "employer_contribution"
    BENEFIT_IN_KIND = "benefit_in_kind"
    MEMO = "memo"


class ComponentMethod(_Choices):
    """How a component's amount is produced."""

    FIXED = "fixed"
    PERCENT = "percent"
    FORMULA = "formula"
    QUANTITY_RATE = "quantity_rate"
    ENTERED = "entered"


class PayFrequency(_Choices):
    """How often a pay group pays."""

    MONTHLY = "monthly"
    SEMI_MONTHLY = "semi_monthly"
    FORTNIGHTLY = "fortnightly"
    WEEKLY = "weekly"
    DAILY = "daily"


class ProrationMethod(_Choices):
    """Divisor basis for prorating a partial period (slice 1: calendar-free + calendar days)."""

    CALENDAR_DAYS = "calendar_days"
    FIXED_26 = "fixed_26"
    FIXED_30 = "fixed_30"


class SalaryBasis(_Choices):
    """Whether an employee's salary amount is entered as gross or basic."""

    GROSS = "gross"
    BASIC = "basic"


class PayslipStatus(_Choices):
    """Lifecycle of a payslip (slice 1 only computes; run lifecycle is a later slice)."""

    COMPUTED = "computed"
