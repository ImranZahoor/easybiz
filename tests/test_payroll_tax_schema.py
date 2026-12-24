from datetime import date
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django_tenants.utils import tenant_context

from easybiz.modules.payroll.enums import StatutoryBase, TaxMethod
from easybiz.modules.payroll.models import StatutoryScheme, TaxRuleSet, TaxSlab

PK = dict(country="PK", tax_year_start=date(2025, 7, 1), tax_year_end=date(2026, 6, 30))


def test_rule_set_slabs_and_scheme_persist(synced, provision):
    tenant = provision(slug="tx1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        TaxRuleSet.objects.all().delete()  # drop the seeded provisional PK set
        rs = TaxRuleSet.objects.create(
            method=TaxMethod.CUMULATIVE_AVERAGING.value, periods_per_year=12,
            surcharge_rate=Decimal("0.09"), surcharge_threshold=Decimal("10000000"),
            rounding=Decimal("1"), active=True, note="provisional", **PK)
        TaxSlab.objects.create(rule_set=rs, lower=Decimal("1200000"), base_tax=Decimal("6000"), rate=Decimal("0.11"), order=2)
        TaxSlab.objects.create(rule_set=rs, lower=Decimal("600000"), base_tax=Decimal("0"), rate=Decimal("0.01"), order=1)
        scheme = StatutoryScheme.objects.create(
            code="eobi", name="EOBI", enabled=False, base=StatutoryBase.MINIMUM_WAGE.value,
            base_amount=Decimal("37000"), employee_rate=Decimal("0.01"), employer_rate=Decimal("0.05"),
            effective_from=date(2025, 7, 1), note="provisional")

        assert [s.lower for s in rs.slabs.order_by("order")] == [Decimal("600000"), Decimal("1200000")]
        assert rs.surcharge_threshold == Decimal("10000000")
        assert scheme.base_amount == Decimal("37000.0000")


def test_rule_set_unique_per_country_year(synced, provision):
    tenant = provision(slug="tx2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        TaxRuleSet.objects.all().delete()  # drop the seeded provisional PK set
        TaxRuleSet.objects.create(method=TaxMethod.CUMULATIVE_AVERAGING.value, **PK)
        with pytest.raises(IntegrityError), transaction.atomic():
            TaxRuleSet.objects.create(method=TaxMethod.FLAT.value, **PK)
