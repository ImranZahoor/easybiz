from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll import queries
from easybiz.modules.payroll.enums import (
    ComponentKind,
    PayFrequency,
    PayslipStatus,
    TaxMethod,
)
from easybiz.modules.payroll.models import PayGroup, Payslip, PayslipLine, TaxRuleSet, TaxSlab
import uuid

BANDS = [(0, 0, 0), (600000, 0, "0.01"), (1200000, 6000, "0.11"),
         (2200000, 116000, "0.23"), (3200000, 346000, "0.30"), (4100000, 616000, "0.35")]


def _rule_set():
    TaxRuleSet.objects.all().delete()  # drop the provisional seeded PK set to avoid collision/ambiguity
    rs = TaxRuleSet.objects.create(
        country="PK", tax_year_start=date(2025, 7, 1), tax_year_end=date(2026, 6, 30),
        method=TaxMethod.CUMULATIVE_AVERAGING.value, periods_per_year=12,
        surcharge_rate=Decimal("0.09"), surcharge_threshold=Decimal("10000000"), rounding=Decimal("1"), active=True)
    for i, (lo, b, r) in enumerate(BANDS):
        TaxSlab.objects.create(rule_set=rs, lower=Decimal(lo), base_tax=Decimal(b), rate=Decimal(r), order=i)
    return rs


def _paid_payslip(emp, group, pstart, pend, taxable_earning, tax_line):
    slip = Payslip.objects.create(employee_id=emp, pay_group=group, period_start=pstart, period_end=pend,
                                  status=PayslipStatus.PAID.value)
    PayslipLine.objects.create(payslip=slip, component_code="basic", component_version_id=uuid.uuid4(),
                               kind=ComponentKind.EARNING.value, method="fixed", amount=Decimal(taxable_earning),
                               taxable=True, sequence=1)
    PayslipLine.objects.create(payslip=slip, component_code="income_tax", component_version_id=uuid.uuid4(),
                               kind=ComponentKind.DEDUCTION.value, method="fixed", amount=Decimal(tax_line),
                               taxable=False, sequence=2)
    return slip


def test_single_month_tax(synced, provision):
    tenant = provision(slug="tc1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        rs = _rule_set()
        g = PayGroup.objects.create(code="m", name="M", frequency=PayFrequency.MONTHLY.value)
        emp = uuid.uuid4()
        # 300,000 taxable this month, no priors → projected 3,600,000 → annual 466,000 → /12 = 38,833
        t = queries.income_tax_for(emp, g, rs, date(2025, 7, 31), Decimal("300000"))
        assert t == Decimal("38833")


def test_mid_year_raise_self_corrects(synced, provision):
    tenant = provision(slug="tc2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        rs = _rule_set()
        g = PayGroup.objects.create(code="m", name="M", frequency=PayFrequency.MONTHLY.value)
        emp = uuid.uuid4()
        _paid_payslip(emp, g, date(2025, 7, 1), date(2025, 7, 31), "300000", "38833")
        # month 2 jumps to 400,000 → projected (700,000/2)*12 = 4,200,000 → annual 651,000
        # to-date = 651,000*2/12 = 108,500; minus 38,833 already paid = 69,667
        t = queries.income_tax_for(emp, g, rs, date(2025, 8, 31), Decimal("400000"))
        assert t == Decimal("69667")


def test_non_monthly_pay_group_skips_tax(synced, provision):
    tenant = provision(slug="tc3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        rs = _rule_set()
        g = PayGroup.objects.create(code="w", name="W", frequency=PayFrequency.WEEKLY.value)
        assert queries.income_tax_for(uuid.uuid4(), g, rs, date(2025, 7, 31), Decimal("300000")) is None
