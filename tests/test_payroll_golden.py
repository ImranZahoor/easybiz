from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayrollInput,
    SalaryStructure,
    StructureComponent,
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
