from datetime import date
from decimal import Decimal

import pytest
from django.db import connection, reset_queries
from django.test.utils import CaptureQueriesContext
from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.engine import compute_payslip, resolve_components
from easybiz.modules.payroll.formula import FormulaError
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayrollInput,
    Payslip,
    SalaryStructure,
    StructureComponent,
)

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _emp(hire=date(2020, 1, 1), termination=None, no="E1"):
    return Employee.objects.create(employee_no=no, first_name="A", last_name="B", hire_date=hire, termination_date=termination)


def _component(code, kind, method, config, prorated=False, limits=None):
    return PayComponent.objects.create(
        code=code, name=code, kind=kind, method=method, config=config, prorated=prorated,
        limits=limits or {}, effective_from=FROM,
    )


def _structure(codes):
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    for order, code in enumerate(codes):
        StructureComponent.objects.create(structure=s, component_code=code, order=order)
    return s


def _salary(emp, structure, overrides=None):
    return EmployeeSalary.objects.create(
        employee_id=emp.id, effective_from=FROM, structure=structure, basis="basic",
        amount=Decimal("50000"), overrides=overrides or {},
    )


def _group(proration="fixed_26", rounding=Decimal("0.0001")):
    return PayGroup.objects.create(
        code="m", name="M", frequency="monthly", proration=proration,
        hours_per_day=Decimal("8"), rounding=rounding,
    )


def _wire(emp, codes, overrides=None):
    """Attach a structure listing ``codes`` + an employee salary, so the engine resolves them."""
    return _salary(emp, _structure(codes), overrides)


def test_fixed_plus_percent(synced, provision):
    tenant = provision(slug="pe1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "50000"})
        _component("hra", "earning", "percent", {"percent": "50", "of": ["basic"]})
        _wire(emp, ["basic", "hra"])
        slip = compute_payslip(emp.id, _group(), PS, PE)
        amounts = {l.component_code: l.amount for l in slip.lines.all()}
        assert amounts == {"basic": Decimal("50000.0000"), "hra": Decimal("25000.0000")}
        assert slip.gross == Decimal("75000.0000") and slip.net == Decimal("75000.0000")


def test_formula_overtime(synced, provision):
    tenant = provision(slug="pe2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "52000"})
        _component("overtime", "earning", "formula",
                   {"formula": "basic / divisor_days / hours_per_day * ot_hours * 2"})
        _wire(emp, ["basic", "overtime"])
        PayrollInput.objects.create(employee_id=emp.id, work_date=PS, input_code="ot_hours",
                                    quantity=Decimal("10"), source_key="k1", period_start=PS, period_end=PE)
        slip = compute_payslip(emp.id, _group(), PS, PE)
        ot = next(l for l in slip.lines.all() if l.component_code == "overtime")
        assert ot.amount == (Decimal("52000") / 26 / 8 * 10 * 2).quantize(Decimal("0.0001"))
        assert ot.formula_result is not None and ot.inputs["basic"] == "52000"


def test_quantity_rate_and_entered(synced, provision):
    tenant = provision(slug="pe3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "40000"})
        _component("piece", "earning", "quantity_rate", {"rate": "12.5", "quantity_input": "units"})
        _component("bonus", "earning", "entered", {"input": "bonus_amt"})
        _wire(emp, ["basic", "piece", "bonus"])
        PayrollInput.objects.create(employee_id=emp.id, work_date=PS, input_code="units", quantity=Decimal("100"), source_key="u1", period_start=PS, period_end=PE)
        PayrollInput.objects.create(employee_id=emp.id, work_date=PS, input_code="bonus_amt", quantity=Decimal("3000"), source_key="b1", period_start=PS, period_end=PE)
        slip = compute_payslip(emp.id, _group(), PS, PE)
        amounts = {l.component_code: l.amount for l in slip.lines.all()}
        assert amounts["piece"] == Decimal("1250.0000") and amounts["bonus"] == Decimal("3000.0000")


def test_midperiod_joiner_prorates(synced, provision):
    tenant = provision(slug="pe4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp(hire=date(2026, 11, 14))  # joins mid-period; 17 days worked (14..30)
        _component("basic", "earning", "fixed", {"amount": "52000"}, prorated=True)
        _wire(emp, ["basic"])
        slip = compute_payslip(emp.id, _group("fixed_26"), PS, PE)
        basic = next(l for l in slip.lines.all() if l.component_code == "basic")
        assert basic.prorated and basic.amount == (Decimal("52000") * 17 / 26).quantize(Decimal("0.0001"))


def test_missing_effective_component_is_skipped(synced, provision):
    tenant = provision(slug="pe5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "50000"})
        s = _structure(["basic", "ghost"])  # "ghost" has no PayComponent
        _salary(emp, s)
        slip = compute_payslip(emp.id, _group(), PS, PE)
        codes = {l.component_code for l in slip.lines.all()}
        assert codes == {"basic"} and slip.gross == Decimal("50000.0000")


def test_override_introduced_cycle_raises_at_compute(synced, provision):
    tenant = provision(slug="pe6", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("a", "earning", "formula", {"formula": "100"})
        _component("b", "earning", "formula", {"formula": "a + 1"})
        s = _structure(["a", "b"])
        # Override makes a depend on b, closing a cycle a->b->a that save never saw.
        _salary(emp, s, overrides={"a": {"formula": "b + 1"}})
        with pytest.raises(FormulaError):
            compute_payslip(emp.id, _group(), PS, PE)


def test_limits_max_clamps(synced, provision):
    tenant = provision(slug="pe7", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "50000"}, limits={"max": "40000"})
        _wire(emp, ["basic"])
        slip = compute_payslip(emp.id, _group(), PS, PE)
        assert next(l for l in slip.lines.all()).amount == Decimal("40000.0000")


def test_recompute_replaces_row(synced, provision):
    tenant = provision(slug="pe8", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "50000"})
        _wire(emp, ["basic"])
        g = _group()
        compute_payslip(emp.id, g, PS, PE)
        compute_payslip(emp.id, g, PS, PE)
        assert Payslip.objects.filter(employee_id=emp.id, pay_group=g, period_start=PS).count() == 1


def test_proration_factor_capped_at_one(synced, provision):
    tenant = provision(slug="pe10", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp(hire=date(2026, 11, 3))  # 28 of 30 days worked, fixed_26 → 28/26 > 1
        _component("basic", "earning", "fixed", {"amount": "52000"}, prorated=True)
        _wire(emp, ["basic"])
        slip = compute_payslip(emp.id, _group("fixed_26"), PS, PE)
        # Capped at 1 — a joiner never out-earns a full-period employee.
        assert next(l for l in slip.lines.all()).amount == Decimal("52000.0000")


def test_rounding_is_half_up(synced, provision):
    tenant = provision(slug="pe11", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        # 100.12345 at 4dp: HALF_UP → 100.1235 (banker's would give 100.1234).
        _component("basic", "earning", "formula", {"formula": "100.12345"})
        _wire(emp, ["basic"])
        slip = compute_payslip(emp.id, _group(), PS, PE)
        assert next(l for l in slip.lines.all()).amount == Decimal("100.1235")


def test_paygroup_rounding_to_whole_units(synced, provision):
    tenant = provision(slug="pe12", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "fixed", {"amount": "50000.75"})
        _wire(emp, ["basic"])
        # Whole-unit currency (e.g. JPY / whole-rupee): 50000.75 rounds half-up to 50001.
        slip = compute_payslip(emp.id, _group(rounding=Decimal("1")), PS, PE)
        assert next(l for l in slip.lines.all()).amount == Decimal("50001.0000")


def test_paygroup_rounding_to_two_dp(synced, provision):
    tenant = provision(slug="pe13", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        _component("basic", "earning", "formula", {"formula": "100.12345"})
        _wire(emp, ["basic"])
        slip = compute_payslip(emp.id, _group(rounding=Decimal("0.01")), PS, PE)
        assert next(l for l in slip.lines.all()).amount == Decimal("100.1200")


def test_resolve_picks_version_effective_for_period(synced, provision):
    tenant = provision(slug="pe14", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        # Two versions: the 2020 one covers the Nov-2026 period; a 2027 one is not yet effective.
        PayComponent.objects.create(code="basic", name="basic", kind="earning", method="fixed",
                                    config={"amount": "50000"}, effective_from=date(2020, 1, 1))
        PayComponent.objects.create(code="basic", name="basic", kind="earning", method="fixed",
                                    config={"amount": "60000"}, effective_from=date(2027, 1, 1))
        _wire(emp, ["basic"])
        slip = compute_payslip(emp.id, _group(), PS, PE)
        assert next(l for l in slip.lines.all()).amount == Decimal("50000.0000")


def test_resolve_batches_component_queries(synced, provision):
    tenant = provision(slug="pe15", modules=("hr", "payroll"))
    with tenant_context(tenant):
        emp = _emp()
        for code in ("a", "b", "c", "d", "e"):
            _component(code, "earning", "fixed", {"amount": "1000"})
        salary = _wire(emp, ["a", "b", "c", "d", "e"])
        reset_queries()  # clear the log filled by provisioning so the deque cap doesn't skew capture
        with CaptureQueriesContext(connection) as ctx:
            resolve_components(salary, PS)
        component_queries = [q for q in ctx.captured_queries if "payroll_paycomponent" in q["sql"]]
        # One batched query regardless of component count — no per-component N+1.
        assert len(component_queries) == 1, component_queries


def test_validate_component_rejects_reserved_and_cycle(synced, provision):
    tenant = provision(slug="pe9", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(PayrollError):
            commands.validate_component("days_in_service", "fixed", {"amount": "1"})
        _component("x", "earning", "formula", {"formula": "y"})
        _component("y", "earning", "formula", {"formula": "1"})
        with pytest.raises(FormulaError):
            commands.validate_component("y", "formula", {"formula": "x"})  # y->x->y
