from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll import queries
from easybiz.modules.payroll.models import StatutoryScheme


def test_minimum_wage_reads_the_enabled_statutory_scheme(synced, provision):
    tenant = provision(slug="mw1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        # schemes seed disabled (provisional); enabling the minimum_wage-based EOBI makes 40000 the floor
        StatutoryScheme.objects.filter(base="minimum_wage").update(enabled=True)
        assert queries.minimum_wage(date(2025, 7, 1)) == Decimal("40000")


def test_minimum_wage_effective_dated_raise(synced, provision):
    tenant = provision(slug="mw2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        StatutoryScheme.objects.filter(base="minimum_wage").update(enabled=True)  # EOBI @ 40000
        StatutoryScheme.objects.create(code="minwage", name="Minimum wage", enabled=True,
                                       base="minimum_wage", base_amount=Decimal("45000"),
                                       effective_from=date(2025, 7, 1))
        assert queries.minimum_wage(date(2025, 6, 30)) == Decimal("40000")  # before the raise
        assert queries.minimum_wage(date(2025, 7, 1)) == Decimal("45000")   # the higher one wins


def test_minimum_wage_none_when_no_enabled_scheme(synced, provision):
    tenant = provision(slug="mw3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        # schemes seed disabled → no minimum wage in force yet
        assert queries.minimum_wage(date(2025, 7, 1)) is None
