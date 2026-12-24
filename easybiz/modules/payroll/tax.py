from decimal import ROUND_HALF_UP, Decimal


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
    projected = (taxable_prior + this_period_taxable) / n * rule_set.periods_per_year
    annual = slab_tax(projected, rule_set)
    to_date = annual * n / rule_set.periods_per_year
    return round_to(max(to_date - tax_paid, Decimal(0)), rule_set.rounding)
