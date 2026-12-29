import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import compute_payslip, entitlement_of
from easybiz.modules.payroll.models import PayGroup, Payslip
from easybiz.modules.piecework import commands as pw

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
    tenant = provision(slug="pwp1", modules=("hr", "payroll", "piecework"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        pw.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        pw.log_production(emp.id, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)  # 100 × 5 = 500
        slip = compute_payslip(emp.id, pg, PS, PE)
        lines = {l.component_code: l for l in slip.lines.all()}
        assert "piecework" in lines
        assert lines["piecework"].amount == Decimal("500") and lines["piecework"].taxable is True
        assert slip.gross == Decimal("500") and slip.net == Decimal("500")


def test_second_run_raises_no_clawback(synced, provision):
    from easybiz.modules.payroll.models import ClawbackObligation
    tenant = provision(slug="pwp2", modules=("hr", "payroll", "piecework"))
    emp, pg = _basic_setup(tenant)
    with tenant_context(tenant):
        pw.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        pw.log_production(emp.id, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)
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
