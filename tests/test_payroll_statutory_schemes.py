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
        StatutoryScheme.objects.all().delete()
        s = _scheme(code="eobi", base=StatutoryBase.MINIMUM_WAGE.value, base_amount=Decimal("37000"),
                    employee_rate=Decimal("0.01"), employer_rate=Decimal("0.05"))
        ee, er = tax.scheme_amounts(s, basic=Decimal("80000"), gross=Decimal("100000"), taxable=Decimal("90000"))
        assert ee == Decimal("370") and er == Decimal("1850")


def test_pf_basic_base_with_ceiling(synced, provision):
    tenant = provision(slug="ss2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        StatutoryScheme.objects.all().delete()
        s = _scheme(code="pf", base=StatutoryBase.BASIC.value, employee_rate=Decimal("0.0833"),
                    employer_rate=Decimal("0.0833"), employee_ceiling=Decimal("50000"),
                    employer_ceiling=Decimal("50000"))
        ee, er = tax.scheme_amounts(s, basic=Decimal("80000"), gross=Decimal("100000"), taxable=Decimal("90000"))
        assert ee == Decimal("4165") and er == Decimal("4165")  # 50,000 ceiling × 8.33%


def test_basic_base_missing_is_zero(synced, provision):
    tenant = provision(slug="ss3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        StatutoryScheme.objects.all().delete()
        s = _scheme(code="pf", base=StatutoryBase.BASIC.value, employee_rate=Decimal("0.0833"),
                    employer_rate=Decimal("0.0833"))
        ee, er = tax.scheme_amounts(s, basic=None, gross=Decimal("100000"), taxable=Decimal("90000"))
        assert ee == Decimal("0") and er == Decimal("0")


def test_disabled_scheme_excluded(synced, provision):
    tenant = provision(slug="ss4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        StatutoryScheme.objects.all().delete()
        _scheme(code="eobi", enabled=True, base=StatutoryBase.FIXED.value, base_amount=Decimal("37000"))
        _scheme(code="pf", enabled=False, base=StatutoryBase.BASIC.value)
        active = queries.active_schemes(date(2025, 7, 31))
        assert [s.code for s in active] == ["eobi"]


def test_active_schemes_picks_version_in_force(synced, provision):
    tenant = provision(slug="ss5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        StatutoryScheme.objects.all().delete()
        _scheme(code="eobi", base=StatutoryBase.MINIMUM_WAGE.value, base_amount=Decimal("37000"),
                employee_rate=Decimal("0.01"), effective_from=date(2020, 1, 1))
        _scheme(code="eobi", base=StatutoryBase.MINIMUM_WAGE.value, base_amount=Decimal("40000"),
                employee_rate=Decimal("0.02"), effective_from=date(2026, 1, 1))
        new = queries.active_schemes(date(2026, 6, 30))
        assert len(new) == 1 and new[0].employee_rate == Decimal("0.02")   # later version in force
        old = queries.active_schemes(date(2025, 6, 30))
        assert old[0].employee_rate == Decimal("0.01")                     # earlier version then


def test_latest_version_disabled_turns_scheme_off(synced, provision):
    tenant = provision(slug="ss6", modules=("hr", "payroll"))
    with tenant_context(tenant):
        StatutoryScheme.objects.all().delete()
        _scheme(code="eobi", enabled=True, effective_from=date(2020, 1, 1))
        _scheme(code="eobi", enabled=False, effective_from=date(2026, 1, 1))  # turned off from 2026
        assert queries.active_schemes(date(2026, 6, 30)) == []
        assert len(queries.active_schemes(date(2025, 6, 30))) == 1
