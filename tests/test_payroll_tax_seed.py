from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.enums import ComponentKind
from easybiz.modules.payroll.models import PayComponent, StatutoryScheme, TaxRuleSet


def test_statutory_markers_seeded(synced, provision):
    tenant = provision(slug="txs1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        kinds = {c.code: c.kind for c in PayComponent.objects.filter(
            code__in=["income_tax", "eobi_ee", "eobi_er", "pf_ee", "pf_er"])}
        assert kinds == {
            "income_tax": ComponentKind.DEDUCTION.value,
            "eobi_ee": ComponentKind.DEDUCTION.value,
            "pf_ee": ComponentKind.DEDUCTION.value,
            "eobi_er": ComponentKind.EMPLOYER_CONTRIBUTION.value,
            "pf_er": ComponentKind.EMPLOYER_CONTRIBUTION.value,
        }


def test_pk_rule_set_and_slabs_seeded(synced, provision):
    tenant = provision(slug="txs2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        rs = TaxRuleSet.objects.get(country="PK", tax_year_start=date(2025, 7, 1))
        assert rs.surcharge_rate == Decimal("0.0900") and rs.surcharge_threshold == Decimal("10000000")
        slabs = [(s.lower, s.base_tax, s.rate) for s in rs.slabs.order_by("order")]
        assert slabs[2] == (Decimal("1200000"), Decimal("6000"), Decimal("0.1100"))
        assert slabs[-1] == (Decimal("4100000"), Decimal("616000"), Decimal("0.3500"))
        assert len(slabs) == 6


def test_schemes_seeded_disabled_and_provisional(synced, provision):
    tenant = provision(slug="txs3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        for code in ("eobi", "pf"):
            s = StatutoryScheme.objects.get(code=code)
            assert s.enabled is False
            assert "provisional" in s.note.lower()
