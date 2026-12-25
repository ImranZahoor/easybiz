from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll import engine
from easybiz.modules.payroll.enums import ComponentKind, TaxMethod
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StatutoryScheme,
    StructureComponent,
    TaxRuleSet,
    TaxSlab,
)
from easybiz.modules.hr.models import Calendar, Employee

FROM = date(2020, 1, 1)
PS, PE = date(2025, 7, 1), date(2025, 7, 31)
BANDS = [(0, 0, 0), (600000, 0, "0.01"), (1200000, 6000, "0.11"),
         (2200000, 116000, "0.23"), (3200000, 346000, "0.30"), (4100000, 616000, "0.35")]


def _line(slip, code):
    return next((l for l in slip.lines.all() if l.component_code == code), None)


def _setup(min_net="0", with_rule_set=True, with_schemes=True):
    TaxRuleSet.objects.all().delete()  # drop the provisional seeded PK set (inactive) to control the scenario
    StatutoryScheme.objects.all().delete()  # drop seeded eobi/pf (same code+effective_from would collide)
    Calendar.objects.update(is_default=False)
    Calendar.objects.create(code="full", name="Full", is_default=True, weekend_days=[])
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "300000"}, taxable=True, effective_from=FROM)
    # income_tax + eobi/pf marker components are seeded by migration 0017 on provision
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="calendar_days", min_net=Decimal(min_net))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g,
                                  amount=Decimal("300000"), basis="basic")
    if with_rule_set:
        rs = TaxRuleSet.objects.create(country="PK", tax_year_start=date(2025, 7, 1), tax_year_end=date(2026, 6, 30),
                                       method=TaxMethod.CUMULATIVE_AVERAGING.value, periods_per_year=12,
                                       surcharge_rate=Decimal("0.09"), surcharge_threshold=Decimal("10000000"),
                                       rounding=Decimal("1"), active=True)
        for i, (lo, b, r) in enumerate(BANDS):
            TaxSlab.objects.create(rule_set=rs, lower=Decimal(lo), base_tax=Decimal(b), rate=Decimal(r), order=i)
    if with_schemes:
        StatutoryScheme.objects.create(code="eobi", name="EOBI", enabled=True, base="minimum_wage",
                                       base_amount=Decimal("37000"), employee_rate=Decimal("0.01"),
                                       employer_rate=Decimal("0.05"), effective_from=FROM)
        StatutoryScheme.objects.create(code="pf", name="PF", enabled=True, base="basic",
                                       employee_rate=Decimal("0.0833"), employer_rate=Decimal("0.0833"),
                                       effective_from=FROM)
    return g, emp


def test_taxed_payslip_has_tax_and_statutory_lines(synced, provision):
    tenant = provision(slug="te1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup()
        slip = engine.compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "income_tax").amount == Decimal("38833.0000")   # 466,000 annual / 12
        assert _line(slip, "eobi_ee").amount == Decimal("370.0000")
        assert _line(slip, "pf_ee").amount == Decimal("24990.0000")        # 8.33% of 300,000
        assert _line(slip, "eobi_er").kind == ComponentKind.EMPLOYER_CONTRIBUTION
        assert _line(slip, "pf_er").amount == Decimal("24990.0000")
        # net excludes employer contributions, includes the three employee deductions
        assert slip.net == Decimal("300000") - Decimal("38833") - Decimal("370") - Decimal("24990")


def test_statutory_excluded_from_entitlement(synced, provision):
    tenant = provision(slug="te2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup()
        slip = engine.compute_payslip(emp.id, g, PS, PE)
        assert engine.entitlement_of(slip) == Decimal("300000")  # tax + EOBI/PF employee excluded


def test_statutory_bypasses_min_net(synced, provision):
    tenant = provision(slug="te3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="290000")  # floor above net-after-tax
        slip = engine.compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "income_tax").amount == Decimal("38833.0000")  # tax still deducted
        assert slip.net < Decimal("290000")  # statutory may push net below the floor


def test_no_rule_set_surfaces_skip(synced, provision):
    tenant = provision(slug="te4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(with_rule_set=False)
        slip = engine.compute_payslip(emp.id, g, PS, PE)
        line = _line(slip, "income_tax")
        # taxable earnings but no rule set → a zero line that SURFACES the reason (not a silent zero)
        assert line is not None and line.amount == Decimal("0.0000")
        assert "skipped" in line.resolved_config
        assert _line(slip, "eobi_ee").amount == Decimal("370.0000")  # schemes still apply


def test_below_threshold_has_no_skip(synced, provision):
    # a rule set IS configured and tax computes to zero (below threshold) — not a misconfiguration,
    # so no surfaced skip line, distinguishable from test_no_rule_set_surfaces_skip
    tenant = provision(slug="te5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup()
        PayComponent.objects.filter(code="basic").update(config={"amount": "40000"})  # 480,000/yr → 0 tax
        EmployeeSalary.objects.filter(employee_id=emp.id).update(amount=Decimal("40000"))
        slip = engine.compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "income_tax") is None  # computed zero, below threshold → no line
