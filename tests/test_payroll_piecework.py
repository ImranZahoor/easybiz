import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import compute_payslip, entitlement_of, shadow_entitlement
from easybiz.modules.payroll.models import PayGroup, Payslip
from easybiz.modules.piecework import commands as pw
from easybiz.modules.production import commands as prod

ACTOR = uuid.uuid4()
PS, PE = date(2025, 7, 1), date(2025, 7, 31)


def _basic_setup(tenant):
    """An employee with a pay group (no basic/structure needed — piece-rate worker)."""
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1))
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30",
                                     hours_per_day=Decimal("8"), rounding=Decimal("1"))
        from easybiz.modules.payroll.models import EmployeeSalary, SalaryStructure
        s = SalaryStructure.objects.create(code="piece", name="Piece", effective_from=date(2020, 1, 1))
        EmployeeSalary.objects.create(employee_id=emp.id, effective_from=date(2020, 1, 1), structure=s, basis="basic", amount=Decimal("0"))
        return emp, pg


def test_piece_pay_appears_as_taxable_earning(synced, provision):
    tenant = provision(slug="pwp1", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)  # 100 × 5 = 500
        slip = compute_payslip(emp.id, pg, PS, PE)
        lines = {l.component_code: l for l in slip.lines.all()}
        assert "piecework" in lines
        assert lines["piecework"].amount == Decimal("500") and lines["piecework"].taxable is True
        assert slip.gross == Decimal("500") and slip.net == Decimal("500")


def test_second_run_raises_no_clawback(synced, provision):
    from easybiz.modules.payroll.models import ClawbackObligation
    tenant = provision(slug="pwp2", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)
        slip = compute_payslip(emp.id, pg, PS, PE)
        slip.status = "paid"
        slip.save(update_fields=["status"])
        # entitlement baseline excludes piecework → a later recompute sees no gap
        assert entitlement_of(slip) == Decimal("0")
        compute_payslip(emp.id, pg, date(2025, 8, 1), date(2025, 8, 31))  # next period
        assert ClawbackObligation.objects.count() == 0  # no spurious clawback


def test_payslip_unchanged_without_piecework_module(synced, provision):
    tenant = provision(slug="pwp3", modules=("hr", "payroll"))  # piecework NOT enabled
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert not slip.lines.filter(component_code="piecework").exists()
        assert slip.gross == Decimal("0")


# --- hours-aware pay: engine injection + entitlement exclusion ----------------------------------
def _add_formula_component(structure, code, formula_str, order):
    """Attach `code` to the structure. Uses the seeded PayComponent if present (piece_makeup /
    piece_ot_premium are seeded on payroll enable), else creates it for an ad-hoc test code."""
    from easybiz.modules.payroll.models import PayComponent, StructureComponent
    PayComponent.objects.get_or_create(
        code=code, effective_from=date(2020, 1, 1),
        defaults=dict(name=code, kind="earning", method="formula", config={"formula": formula_str}, taxable=True))
    StructureComponent.objects.create(structure=structure, component_code=code, order=order)


def _enable_min_wage(amount="48000"):
    from easybiz.modules.payroll.models import StatutoryScheme
    StatutoryScheme.objects.filter(base="minimum_wage").update(enabled=True, base_amount=Decimal(amount))


def test_makeup_from_injected_namespace_inputs(synced, provision):
    tenant = provision(slug="pwhe1", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # /240 monthly hours = Rs 200/hr
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_makeup",
                               "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)  # 4000 × 5 = 20000
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)  # floor = 200 × 160 = 32000
        slip = compute_payslip(emp.id, pg, PS, PE)
        makeup = slip.lines.get(component_code="piece_makeup")
        assert makeup.amount == Decimal("12000") and makeup.taxable is True  # 32000 - 20000
        assert slip.gross == Decimal("32000")  # piecework 20000 + make-up 12000


def test_makeup_excluded_from_entitlement_no_clawback(synced, provision):
    from easybiz.modules.payroll.models import ClawbackObligation, SalaryStructure
    tenant = provision(slug="pwhe2", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        _enable_min_wage("48000")
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_makeup",
                               "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)
        slip = compute_payslip(emp.id, pg, PS, PE)
        slip.status = "paid"; slip.save(update_fields=["status"])
        assert entitlement_of(slip) == Decimal("0")  # make-up + piecework both outside the baseline
        compute_payslip(emp.id, pg, date(2025, 8, 1), date(2025, 8, 31))  # recompute a later period
        assert ClawbackObligation.objects.count() == 0  # no spurious clawback from the period-actuals


def test_no_hours_skips_makeup_without_crash(synced, provision):
    tenant = provision(slug="pwhe3", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")
        structure = SalaryStructure.objects.get(code="piece")
        _add_formula_component(structure, "piece_makeup", "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        _add_formula_component(structure, "piece_ot_premium", "max(piece_hourly, min_wage_hourly) * (2 - 1) * ot_hours", 1)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)  # 20000, but NO hours logged
        slip = compute_payslip(emp.id, pg, PS, PE)  # worked_hours=0, piece_hourly guarded — must not raise
        assert slip.lines.get(component_code="piece_makeup").amount == Decimal("0")  # max(0, 0 - 20000)
        assert slip.lines.get(component_code="piece_ot_premium").amount == Decimal("0")  # ot_hours 0
        assert slip.gross == Decimal("20000")  # just the piecework line


def test_piecework_hours_used_when_attendance_enabled_but_empty(synced, provision):
    """A piece worker on an attendance-enabled tenant who doesn't clock in: attendance has no hours,
    so the engine must fall back to the piecework WorkedHours log — not treat hours as zero."""
    tenant = provision(slug="pwhe7", modules=("hr", "payroll", "piecework", "production", "attendance"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # floor 200/hr
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_makeup",
                               "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)  # 20000
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)  # floor 32000; no attendance punches
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert slip.lines.get(component_code="piece_makeup").amount == Decimal("12000")  # fallback hours used


def test_reject_lowers_piece_but_makeup_tops_up_to_floor(synced, provision):
    """Rejecting pieces cuts piece pay but not hours, so the make-up floor absorbs it — the worker
    still reaches the minimum wage for hours worked."""
    tenant = provision(slug="pwhe8", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # floor 200/hr → 160h = 32000
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_makeup",
                               "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "10", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "3500", date(2025, 7, 10), actor_id=ACTOR)  # 35000 produced
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)
        prod.log_rejection(emp.id, "stitch", "1500", date(2025, 7, 10), "defects", actor_id=ACTOR)  # -15000 → net 20000
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert slip.lines.get(component_code="piecework").amount == Decimal("20000")  # paid on accepted output
        assert slip.lines.get(component_code="piece_makeup").amount == Decimal("12000")  # 32000 - 20000
        assert slip.gross == Decimal("32000")  # still the legal floor despite the scrap


def test_team_share_flows_into_piecework_line_and_makeup(synced, provision):
    """A team member's payslip counts their share of team output as piecework, and make-up computes
    on that share — no payroll change needed, it rides through PieceworkProvider.piece_pay."""
    tenant = provision(slug="pwhe9", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # floor 200/hr → 160h = 32000
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_makeup",
                               "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        ou = uuid.uuid4()  # emp's line = their org unit; they're the sole member
        emp.org_unit_id = ou; emp.save(update_fields=["org_unit_id"])
        prod.log_team_production(ou, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)  # team 20000, 1 member
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert slip.lines.get(component_code="piecework").amount == Decimal("20000")  # full team share
        assert slip.lines.get(component_code="piece_makeup").amount == Decimal("12000")  # 32000 - 20000
        assert slip.gross == Decimal("32000")


def test_idle_pay_paid_at_minimum_wage(synced, provision):
    """Non-productive (idle) time is paid separately at >= minimum wage, on top of piece/make-up."""
    tenant = provision(slug="pwhe10", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # 200/hr
        structure = SalaryStructure.objects.get(code="piece")
        _add_formula_component(structure, "piece_makeup", "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        _add_formula_component(structure, "idle_pay", "idle_hours * min_wage_hourly", 1)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)  # 20000
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "150", "0", "10", actor_id=ACTOR)  # 150 productive + 10 idle
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert slip.lines.get(component_code="idle_pay").amount == Decimal("2000")  # 10 × 200
        # make-up floors productive hours only: 200×150 - 20000 = 10000
        assert slip.lines.get(component_code="piece_makeup").amount == Decimal("10000")
        assert slip.gross == Decimal("32000")  # 20000 piece + 10000 make-up + 2000 idle


def test_high_output_keeps_piece_pay_no_makeup(synced, provision):
    tenant = provision(slug="pwhe4", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # floor 200/hr
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_makeup",
                               "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "10", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "5000", date(2025, 7, 10), actor_id=ACTOR)  # 50000 > floor 32000
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert slip.lines.get(component_code="piece_makeup").amount == Decimal("0")  # high performer keeps piece pay
        assert slip.gross == Decimal("50000")


def test_ot_premium_paid_at_double_rate(synced, provision):
    tenant = provision(slug="pwhe5", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        from easybiz.modules.payroll.models import SalaryStructure
        _enable_min_wage("48000")  # floor 200/hr
        _add_formula_component(SalaryStructure.objects.get(code="piece"), "piece_ot_premium",
                               "max(piece_hourly, min_wage_hourly) * (2 - 1) * ot_hours", 0)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "10", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "3400", date(2025, 7, 10), actor_id=ACTOR)  # 34000 over 170h → 200/hr
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", "10", actor_id=ACTOR)  # 160 reg + 10 OT
        slip = compute_payslip(emp.id, pg, PS, PE)
        # piece_hourly = 34000/170 = 200 = floor; premium = 200 × (2-1) × 10 = 2000
        assert slip.lines.get(component_code="piece_ot_premium").amount == Decimal("2000")


def test_nondeferrable_deduction_on_piece_worker_no_spurious_arrears(synced, provision):
    """A piece worker whose only earnings are piece/make-up (excluded) plus a non-deferrable deduction:
    the stored entitlement baseline must equal the shadow recompute, or the gap drives false arrears."""
    from easybiz.modules.payroll.models import PayComponent, SalaryStructure, StructureComponent
    tenant = provision(slug="pwhe6", modules=("hr", "payroll", "piecework", "production"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        _enable_min_wage("48000")
        structure = SalaryStructure.objects.get(code="piece")
        _add_formula_component(structure, "piece_makeup", "max(0, min_wage_hourly * worked_hours - piece_pay)", 0)
        PayComponent.objects.create(code="advance", name="Advance", kind="deduction", method="fixed",
                                    config={"amount": "3000"}, deferrable=False, effective_from=date(2020, 1, 1))
        StructureComponent.objects.create(structure=structure, component_code="advance", order=1)
        prod.create_operation("stitch", "Stitch", actor_id=ACTOR); pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp.id, "stitch", "4000", date(2025, 7, 10), actor_id=ACTOR)  # 20000 piece
        prod.log_worked_hours(emp.id, date(2025, 7, 10), "160", actor_id=ACTOR)
        slip = compute_payslip(emp.id, pg, PS, PE)
        # the 3000 advance is paid out of piece money; neither baseline should count it as a shortfall
        assert entitlement_of(slip) == shadow_entitlement(emp.id, pg, PS, PE) == Decimal("0")
