from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll import queries, tax
from easybiz.modules.payroll.enums import TaxMethod
from easybiz.modules.payroll.models import TaxRuleSet, TaxSlab

BANDS = [
    (0, 0, 0),
    (600000, 0, "0.01"),
    (1200000, 6000, "0.11"),
    (2200000, 116000, "0.23"),
    (3200000, 346000, "0.30"),
    (4100000, 616000, "0.35"),
]


def _pk_rule_set(start=date(2025, 7, 1), end=date(2026, 6, 30), active=True, country="PK"):
    rs = TaxRuleSet.objects.create(
        country=country, tax_year_start=start, tax_year_end=end, method=TaxMethod.CUMULATIVE_AVERAGING.value,
        periods_per_year=12, surcharge_rate=Decimal("0.09"), surcharge_threshold=Decimal("10000000"),
        rounding=Decimal("1"), active=active)
    for i, (lower, base, rate) in enumerate(BANDS):
        TaxSlab.objects.create(rule_set=rs, lower=Decimal(lower), base_tax=Decimal(base), rate=Decimal(rate), order=i)
    return rs


def test_slab_tax_values(synced, provision):
    tenant = provision(slug="ts1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        TaxRuleSet.objects.all().delete()  # drop the seeded provisional PK set
        rs = _pk_rule_set()
        assert tax.slab_tax(Decimal("600000"), rs) == Decimal("0")
        assert tax.slab_tax(Decimal("1200000"), rs) == Decimal("6000")  # boundary
        assert tax.slab_tax(Decimal("2200000"), rs) == Decimal("116000")
        assert tax.slab_tax(Decimal("5000000"), rs) == Decimal("931000")  # 616000 + 35% of 900000


def test_surcharge_only_above_threshold(synced, provision):
    tenant = provision(slug="ts2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        TaxRuleSet.objects.all().delete()  # drop the seeded provisional PK set
        rs = _pk_rule_set()
        at = tax.slab_tax(Decimal("10000000"), rs)  # exactly at threshold → no surcharge
        over = tax.slab_tax(Decimal("10000001"), rs)  # just over → 9% surcharge
        base_at = Decimal("616000") + Decimal("0.35") * (Decimal("10000000") - Decimal("4100000"))
        assert at == base_at.quantize(Decimal("1"))
        base_over = Decimal("616000") + Decimal("0.35") * (Decimal("10000001") - Decimal("4100000"))
        assert over == (base_over * Decimal("1.09")).quantize(Decimal("1"))


def test_active_rule_set_resolution(synced, provision):
    tenant = provision(slug="ts3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        TaxRuleSet.objects.all().delete()  # drop the seeded provisional PK set
        rs = _pk_rule_set()
        assert queries.active_tax_rule_set(date(2025, 12, 31)) == rs
        assert queries.active_tax_rule_set(date(2027, 1, 1)) is None  # out of window
        # a second overlapping active set → ambiguous → None
        _pk_rule_set(start=date(2025, 1, 1), end=date(2026, 12, 31), active=True)
        assert queries.active_tax_rule_set(date(2025, 12, 31)) is None
