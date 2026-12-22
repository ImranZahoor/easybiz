import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.enums import PayslipStatus
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    Payslip,
    PayslipLine,
    SalaryStructure,
    StructureComponent,
)

FROM = date(2020, 1, 1)
OCT = (date(2026, 10, 1), date(2026, 10, 31))
NOV = (date(2026, 11, 1), date(2026, 11, 30))


def _setup():
    PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                config={"amount": "50000"}, effective_from=FROM)
    s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="basic", order=0)
    g = PayGroup.objects.create(code="m", name="M", proration="fixed_26", hours_per_day=Decimal("8"))
    emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=FROM)
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=FROM, structure=s, pay_group=g, amount=Decimal("50000"))
    return g, emp, s


def _paid_october(emp, g, basic="50000", settled=None):
    slip = Payslip.objects.create(employee_id=emp.id, pay_group=g, period_start=OCT[0], period_end=OCT[1],
                                  status=PayslipStatus.PAID.value, gross=Decimal(basic), net=Decimal(basic),
                                  settled_entitlement=settled)
    PayslipLine.objects.create(payslip=slip, sequence=0, component_code="basic", component_version_id=uuid.uuid4(),
                               kind="earning", method="fixed", amount=Decimal(basic))
    return slip


def _raise_in_october(emp, g, s, amount="60000"):
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=OCT[0], structure=s, pay_group=g,
                                  amount=Decimal(amount), overrides={"basic": {"amount": amount}})


def _arrears(slip):
    return next((l for l in slip.lines.all() if l.component_code == "arrears"), None)


def test_backdated_raise_produces_arrears(synced, provision):
    tenant = provision(slug="ar1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        _paid_october(emp, g)  # paid at 50,000
        _raise_in_october(emp, g, s, "60000")  # back-dated raise
        nov = compute_payslip(emp.id, g, NOV[0], NOV[1])
        arr = _arrears(nov)
        assert arr is not None and arr.amount == Decimal("10000.00")
        assert nov.net == Decimal("70000.00")  # 60,000 Nov base + 10,000 Oct arrears
        assert arr.resolved_config["arrears"][0]["period_start"] == OCT[0].isoformat()


def test_no_backdated_change_no_arrears(synced, provision):
    tenant = provision(slug="ar2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, _s = _setup()
        _paid_october(emp, g)  # paid 50,000, nothing changed
        nov = compute_payslip(emp.id, g, NOV[0], NOV[1])
        assert _arrears(nov) is None


def test_already_settled_period_no_arrears(synced, provision):
    tenant = provision(slug="ar3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        _paid_october(emp, g, settled="60000")  # already settled at the raised level
        _raise_in_october(emp, g, s, "60000")
        nov = compute_payslip(emp.id, g, NOV[0], NOV[1])
        assert _arrears(nov) is None
