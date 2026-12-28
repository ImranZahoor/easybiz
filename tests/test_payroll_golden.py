from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayrollInput,
    SalaryStructure,
    StatutoryScheme,
    StructureComponent,
    TaxRuleSet,
)

FROM = date(2020, 1, 1)


def build_tenant(tenant, fixture: dict):
    """Materialize a fixture {employee, components, structure, salary, inputs, pay_group} in the tenant."""
    with tenant_context(tenant):
        e = fixture["employee"]
        emp = Employee.objects.create(
            employee_no=e["employee_no"], first_name="G", last_name="P",
            hire_date=e["hire_date"], termination_date=e.get("termination_date"),
        )
        for c in fixture["components"]:
            PayComponent.objects.create(effective_from=FROM, **c)
        s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
        for order, code in enumerate(fixture["structure"]):
            StructureComponent.objects.create(structure=s, component_code=code, order=order)
        EmployeeSalary.objects.create(
            employee_id=emp.id, effective_from=FROM, structure=s, basis="basic",
            amount=fixture["salary_amount"],
        )
        for i in fixture["inputs"]:
            PayrollInput.objects.create(employee_id=emp.id, **i)
        g = PayGroup.objects.create(code="m", name="M", frequency="monthly", **fixture["pay_group"])
        return emp, g


def assert_golden(tenant, emp, group, period, expected):
    with tenant_context(tenant):
        slip = compute_payslip(emp.id, group, period[0], period[1])
        lines = {l.component_code: l.amount for l in slip.lines.all()}
        assert lines == expected["lines"], lines
        assert slip.gross == expected["gross"]
        assert slip.total_deductions == expected["total_deductions"]
        assert slip.net == expected["net"]
        for line in slip.lines.all():  # every line explains itself
            assert line.component_version_id is not None
            assert isinstance(line.inputs, dict) and isinstance(line.resolved_config, dict)


# Golden: Staff pay, fixed_26 pay group, employee JOINS 2026-11-14 (17 of Nov's days).
# basic 52,000 (prorated) ; house_rent 50% of basic (prorated) ; transport 5,000 (prorated) ;
# overtime = basic/26/8 * ot_hours(10) * 2 (not prorated — it's actual worked hours).
#   basic    = 52000 * 17/26                 = 34000.0000
#   house    = (52000*0.5) * 17/26 = 26000*17/26 = 17000.0000
#   transport= 5000 * 17/26                  = 3269.2308  (5000*17/26 = 3269.23076923…)
#   overtime = 52000/26/8 * 10 * 2           = 5000.0000
GOLDEN = {
    "employee": {"employee_no": "G-1", "hire_date": date(2026, 11, 14)},
    "components": [
        {"code": "basic", "name": "Basic", "kind": "earning", "method": "fixed", "config": {"amount": "52000"}, "prorated": True},
        {"code": "house_rent", "name": "House rent", "kind": "earning", "method": "percent", "config": {"percent": "50", "of": ["basic"]}, "prorated": True},
        {"code": "transport", "name": "Transport", "kind": "earning", "method": "fixed", "config": {"amount": "5000"}, "prorated": True},
        {"code": "overtime", "name": "Overtime", "kind": "earning", "method": "formula", "config": {"formula": "basic / divisor_days / hours_per_day * ot_hours * 2"}},
    ],
    "structure": ["basic", "house_rent", "transport", "overtime"],
    "salary_amount": Decimal("52000"),
    "inputs": [{"work_date": date(2026, 11, 20), "input_code": "ot_hours", "quantity": Decimal("10"), "source_key": "g-ot", "period_start": date(2026, 11, 1), "period_end": date(2026, 11, 30)}],
    "pay_group": {"proration": "fixed_26", "hours_per_day": Decimal("8"), "rounding": Decimal("0.0001")},
}


def test_golden_payslip_joiner(synced, provision):
    tenant = provision(slug="pgold", modules=("hr", "payroll"))
    emp, group = build_tenant(tenant, GOLDEN)
    expected = {
        "lines": {
            "basic": Decimal("34000.0000"),
            "house_rent": Decimal("17000.0000"),
            "transport": (Decimal("5000") * 17 / 26).quantize(Decimal("0.0001")),
            "overtime": Decimal("5000.0000"),
        },
        "gross": Decimal("34000.0000") + Decimal("17000.0000") + (Decimal("5000") * 17 / 26).quantize(Decimal("0.0001")) + Decimal("5000.0000"),
        "total_deductions": Decimal("0.0000"),
        "net": None,  # set below
    }
    expected["net"] = expected["gross"]
    assert_golden(tenant, emp, group, (date(2026, 11, 1), date(2026, 11, 30)), expected)


# ---- Statutory goldens: real PK TY2026 (Jul 2025–Jun 2026) income tax + EOBI + PF ----
# Reference values confirmed against the Finance Act 2025 salaried slabs, EOBI (min wage Rs 40,000:
# employee 1% = 400, employer 5% = 2,000) and an 8.33%-of-basic provident fund. First period of the
# tax year (no prior YTD) → monthly tax = round( slab_tax(12 × taxable) / 12 ). These are the numbers
# an accountant confirms to sign off go-live; keep this table and the seed in lockstep.
PK_PERIOD = (date(2025, 7, 1), date(2025, 7, 31))


def activate_pk_statutory(tenant):
    """Turn the seeded (provisional) PK tax year + EOBI/PF on — exactly what an accountant-gated
    go-live does. The slabs/rates themselves are the shipped seed; this only flips the switches."""
    with tenant_context(tenant):
        TaxRuleSet.objects.filter(country="PK").update(active=True)
        StatutoryScheme.objects.filter(code__in=["eobi", "pf"]).update(enabled=True)


def statutory_fixture(employee_no, basic):
    return {
        "employee": {"employee_no": employee_no, "hire_date": date(2025, 6, 1)},  # full period
        "components": [
            {"code": "basic", "name": "Basic", "kind": "earning", "method": "fixed",
             "config": {"amount": str(basic)}, "taxable": True, "prorated": False},
        ],
        "structure": ["basic"],
        "salary_amount": Decimal(str(basic)),
        "inputs": [],
        "pay_group": {"proration": "fixed_30", "hours_per_day": Decimal("8"), "rounding": Decimal("1")},
    }


@pytest.mark.parametrize(
    "basic,income_tax,pf,net,has_tax",
    [
        (Decimal("45000"), Decimal("0"), Decimal("3749"), Decimal("40851"), False),      # below 600k/yr → no tax
        (Decimal("100000"), Decimal("500"), Decimal("8330"), Decimal("90770"), True),    # 1% band
        (Decimal("250000"), Decimal("25000"), Decimal("20825"), Decimal("203775"), True),  # 23% band
    ],
)
def test_golden_statutory_payslip(synced, provision, basic, income_tax, pf, net, has_tax):
    tenant = provision(slug=f"pgs{int(basic)}", modules=("hr", "payroll"))
    activate_pk_statutory(tenant)
    emp, group = build_tenant(tenant, statutory_fixture(f"GS-{int(basic)}", basic))
    with tenant_context(tenant):
        slip = compute_payslip(emp.id, group, PK_PERIOD[0], PK_PERIOD[1])
        lines = {l.component_code: l.amount for l in slip.lines.all()}
        expected = {
            "basic": basic,
            "eobi_ee": Decimal("400"),
            "eobi_er": Decimal("2000"),
            "pf_ee": pf,
            "pf_er": pf,  # 8.33% of basic, same for employer
        }
        if has_tax:
            expected["income_tax"] = income_tax
        assert lines == expected, lines
        assert slip.gross == basic
        assert slip.total_deductions == income_tax + Decimal("400") + pf  # employer lines excluded
        assert slip.net == net
