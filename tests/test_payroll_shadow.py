from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import shadow_entitlement
from easybiz.modules.payroll.enums import LoanStatus
from easybiz.modules.payroll.models import (
    EmployeeLoan,
    EmployeeSalary,
    PayComponent,
    PayGroup,
    Payslip,
    SalaryStructure,
    StructureComponent,
)

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _setup():
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "50000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g, amount=Decimal("50000"))
    return g, emp, s


def test_shadow_entitlement_excludes_loans_and_never_persists(synced, provision):
    tenant = provision(slug="sh1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, _s = _setup()
        EmployeeLoan.objects.create(employee_id=emp.id, principal=Decimal("50000"), installment=Decimal("10000"),
                                    balance=Decimal("50000"), number="LN-1", status=LoanStatus.ACTIVE.value)
        ent = shadow_entitlement(emp.id, g, PS, PE)
        assert ent == Decimal("50000.00")  # basic only — the loan installment is NOT in entitlement
        assert Payslip.objects.count() == 0  # shadow never writes a payslip


def test_shadow_picks_up_backdated_raise(synced, provision):
    tenant = provision(slug="sh2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        # A raise back-dated into October: a later-effective salary overriding basic to 60,000.
        EmployeeSalary.objects.create(employee_id=emp.id, effective_from=date(2026, 10, 1), structure=s,
                                      pay_group=g, amount=Decimal("60000"), overrides={"basic": {"amount": "60000"}})
        assert shadow_entitlement(emp.id, g, PS, PE) == Decimal("60000.00")
