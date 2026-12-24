from decimal import ROUND_HALF_UP, Decimal

from easybiz.modules.payroll.enums import StatutoryBase


def round_to(amount: Decimal, step: Decimal) -> Decimal:
    """Round to the nearest multiple of `step` (step 1 = whole currency unit)."""
    if step <= 0:
        return amount
    return (amount / step).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * step


def slab_tax(annual: Decimal, rule_set) -> Decimal:
    """Annual income tax for a taxable figure: the containing slab's base + marginal rate on the
    excess, plus the surcharge when the figure exceeds the threshold. Rounded to the rule's step."""
    band = None
    for slab in rule_set.slabs.order_by("lower"):
        if slab.lower <= annual:
            band = slab
        else:
            break
    tax = Decimal(0) if band is None else band.base_tax + band.rate * (annual - band.lower)
    if rule_set.surcharge_threshold and annual > rule_set.surcharge_threshold:
        tax += tax * rule_set.surcharge_rate
    return round_to(tax, rule_set.rounding)


def income_tax(this_period_taxable: Decimal, taxable_prior: Decimal, paid_count: int,
               tax_paid: Decimal, rule_set) -> Decimal:
    """This period's income tax by cumulative averaging: project annual income from year-to-date,
    take the share owed through this period, net off tax already deducted this year."""
    n = paid_count + 1
    if rule_set.periods_per_year <= 0 or n <= 0:
        return Decimal(0)  # defensive: a validated rule set never has 0 periods (commands reject it)
    projected = (taxable_prior + this_period_taxable) / n * rule_set.periods_per_year
    annual = slab_tax(projected, rule_set)
    to_date = annual * n / rule_set.periods_per_year
    return round_to(max(to_date - tax_paid, Decimal(0)), rule_set.rounding)


def scheme_amounts(scheme, *, basic, gross, taxable):
    """(employee, employer) contribution for a statutory scheme, each = base × rate, capped at the
    scheme's ceiling, rounded to the rupee. A `basic`-based scheme with no basic figure yields zero."""
    if scheme.base in (StatutoryBase.MINIMUM_WAGE.value, StatutoryBase.FIXED.value):
        base_value = scheme.base_amount
    elif scheme.base == StatutoryBase.BASIC.value:
        base_value = basic or Decimal(0)
    elif scheme.base == StatutoryBase.GROSS.value:
        base_value = gross or Decimal(0)
    else:
        base_value = taxable or Decimal(0)
    employee = round_to(min(base_value, scheme.employee_ceiling or base_value) * scheme.employee_rate, Decimal("1"))
    employer = round_to(min(base_value, scheme.employer_ceiling or base_value) * scheme.employer_rate, Decimal("1"))
    return employee, employer
