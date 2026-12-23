from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.enums import ClawbackStatus
from easybiz.modules.payroll.models import ClawbackObligation, EmployeeSalary

from tests.test_payroll_arrears import _setup, _paid_october, _raise_in_october, _arrears, OCT, NOV


def _cut_in_october(emp, g, s, amount="40000"):
    EmployeeSalary.objects.create(employee_id=emp.id, effective_from=OCT[0], structure=s, pay_group=g,
                                  amount=Decimal(amount), overrides={"basic": {"amount": amount}})


def _obligations(emp):
    return ClawbackObligation.objects.filter(employee_id=emp.id)


def test_overpayment_creates_pending_obligation(synced, provision):
    tenant = provision(slug="cbd1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        _paid_october(emp, g, basic="50000")  # paid 50,000
        _cut_in_october(emp, g, s, "40000")   # back-dated cut -> overpaid 10,000
        compute_payslip(emp.id, g, NOV[0], NOV[1])
        rows = _obligations(emp)
        assert rows.count() == 1
        row = rows.first()
        assert row.status == ClawbackStatus.PENDING_APPROVAL and row.amount == Decimal("10000.00")


def test_detection_idempotent(synced, provision):
    tenant = provision(slug="cbd2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        _paid_october(emp, g, basic="50000")
        _cut_in_october(emp, g, s, "40000")
        compute_payslip(emp.id, g, NOV[0], NOV[1])
        compute_payslip(emp.id, g, NOV[0], NOV[1])  # recompute
        assert _obligations(emp).count() == 1


def test_rise_makes_arrears_not_clawback(synced, provision):
    tenant = provision(slug="cbd3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        _paid_october(emp, g, basic="50000")
        _raise_in_october(emp, g, s, "60000")  # back-dated raise
        nov = compute_payslip(emp.id, g, NOV[0], NOV[1])
        assert _arrears(nov) is not None and _obligations(emp).count() == 0


def test_no_change_no_obligation(synced, provision):
    tenant = provision(slug="cbd4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        _paid_october(emp, g, basic="50000")  # no back-dated change
        compute_payslip(emp.id, g, NOV[0], NOV[1])
        assert _obligations(emp).count() == 0
