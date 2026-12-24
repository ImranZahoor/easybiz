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
