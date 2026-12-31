"""Module lifecycle regression: `requires` edges are enforced (a dependent can't enable without its
requirement; a required module can't be disabled while a dependent is enabled), and disabling an
*optionally*-consumed provider leaves the consumer working. Hard-requires graph: payroll→hr, piecework→production."""
import uuid
from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.kernel import lifecycle
from easybiz.core.kernel.lifecycle import LifecycleError


def _payroll_employee(tenant):
    """A minimal employee + pay group so compute_payslip runs (gross 0, no structure)."""
    from easybiz.modules.hr.models import Employee
    from easybiz.modules.payroll.models import EmployeeSalary, PayGroup, SalaryStructure
    emp = Employee.objects.create(employee_no="E1", first_name="A", last_name="B", hire_date=date(2024, 1, 1))
    pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30",
                                 hours_per_day=Decimal("8"), rounding=Decimal("1"))
    s = SalaryStructure.objects.create(code="s", name="S", effective_from=date(2020, 1, 1))
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=date(2020, 1, 1), structure=s, basis="basic", amount=Decimal("0"))
    return emp, pg


def test_enabling_a_dependent_without_its_requirement_is_blocked(synced, provision):
    tenant = provision(slug="deps1", modules=())
    with tenant_context(tenant):
        with pytest.raises(LifecycleError):
            lifecycle.enable_module(tenant, "piecework")  # requires production
        with pytest.raises(LifecycleError):
            lifecycle.enable_module(tenant, "payroll")    # requires hr


def test_disabling_a_required_module_is_blocked_while_a_dependent_is_enabled(synced, provision):
    tenant = provision(slug="deps2", modules=("production", "piecework", "hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(LifecycleError):
            lifecycle.disable_module(tenant, "production")  # piecework requires it
        with pytest.raises(LifecycleError):
            lifecycle.disable_module(tenant, "hr")          # payroll requires it


def test_disable_piecework_leaves_payroll_working(synced, provision):
    tenant = provision(slug="deps3", modules=("hr", "payroll", "production", "piecework"))
    with tenant_context(tenant):
        lifecycle.disable_module(tenant, "piecework")  # leaf — nothing requires it, so allowed
        emp, pg = _payroll_employee(tenant)
        from easybiz.modules.payroll.engine import compute_payslip
        slip = compute_payslip(emp.id, pg, date(2025, 7, 1), date(2025, 7, 31))  # must not raise
        assert not slip.lines.filter(component_code="piecework").exists()  # no piece pay without the provider
        assert slip.gross == Decimal("0")


def test_disable_attendance_leaves_payroll_working(synced, provision):
    tenant = provision(slug="deps4", modules=("hr", "payroll", "attendance"))
    with tenant_context(tenant):
        lifecycle.disable_module(tenant, "attendance")  # payroll consumes WorkedTimeProvider optionally
        emp, pg = _payroll_employee(tenant)
        from easybiz.modules.payroll.engine import compute_payslip
        slip = compute_payslip(emp.id, pg, date(2025, 7, 1), date(2025, 7, 31))  # must not raise
        assert slip.gross == Decimal("0")


def test_disable_in_dependency_order_then_reenable(synced, provision):
    tenant = provision(slug="deps5", modules=("production", "piecework"))
    with tenant_context(tenant):
        with pytest.raises(LifecycleError):
            lifecycle.disable_module(tenant, "production")  # blocked while piecework enabled
        lifecycle.disable_module(tenant, "piecework")       # disable the dependent first
        lifecycle.disable_module(tenant, "production")      # now allowed
        with pytest.raises(LifecycleError):
            lifecycle.enable_module(tenant, "piecework")    # re-enabling needs production again
        lifecycle.enable_module(tenant, "production")
        lifecycle.enable_module(tenant, "piecework")        # ok once its requirement is back
