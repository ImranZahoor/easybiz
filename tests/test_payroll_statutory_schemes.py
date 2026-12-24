from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll import queries, tax
from easybiz.modules.payroll.enums import StatutoryBase
from easybiz.modules.payroll.models import StatutoryScheme


def _scheme(**kw):
    base = dict(name="S", enabled=True, effective_from=date(2020, 1, 1))
    base.update(kw)
    return StatutoryScheme.objects.create(**base)


def test_eobi_fixed_base(synced, provision):
    tenant = provision(slug="ss1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        s = _scheme(code="eobi", base=StatutoryBase.MINIMUM_WAGE.value, base_amount=Decimal("37000"),
                    employee_rate=Decimal("0.01"), employer_rate=Decimal("0.05"))
        ee, er = tax.scheme_amounts(s, basic=Decimal("80000"), gross=Decimal("100000"), taxable=Decimal("90000"))
        assert ee == Decimal("370") and er == Decimal("1850")


def test_pf_basic_base_with_ceiling(synced, provision):
    tenant = provision(slug="ss2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        s = _scheme(code="pf", base=StatutoryBase.BASIC.value, employee_rate=Decimal("0.0833"),
                    employer_rate=Decimal("0.0833"), employee_ceiling=Decimal("50000"),
                    employer_ceiling=Decimal("50000"))
        ee, er = tax.scheme_amounts(s, basic=Decimal("80000"), gross=Decimal("100000"), taxable=Decimal("90000"))
        assert ee == Decimal("4165") and er == Decimal("4165")  # 50,000 ceiling × 8.33%


def test_basic_base_missing_is_zero(synced, provision):
    tenant = provision(slug="ss3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        s = _scheme(code="pf", base=StatutoryBase.BASIC.value, employee_rate=Decimal("0.0833"),
                    employer_rate=Decimal("0.0833"))
        ee, er = tax.scheme_amounts(s, basic=None, gross=Decimal("100000"), taxable=Decimal("90000"))
        assert ee == Decimal("0") and er == Decimal("0")


def test_disabled_scheme_excluded(synced, provision):
    tenant = provision(slug="ss4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        _scheme(code="eobi", enabled=True, base=StatutoryBase.FIXED.value, base_amount=Decimal("37000"))
        _scheme(code="pf", enabled=False, base=StatutoryBase.BASIC.value)
        active = queries.active_schemes(date(2025, 7, 31))
        assert [s.code for s in active] == ["eobi"]
