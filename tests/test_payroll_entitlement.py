import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.engine import entitlement_of
from easybiz.modules.payroll.models import PayGroup, Payslip, PayslipLine

PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _line(slip, code, kind, amount):
    PayslipLine.objects.create(
        payslip=slip, sequence=0, component_code=code, component_version_id=uuid.uuid4(), kind=kind,
        method="fixed", amount=Decimal(amount),
    )


def test_entitlement_excludes_loan_and_arrears(synced, provision):
    tenant = provision(slug="ent1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = PayGroup.objects.create(code="m", name="M")
        slip = Payslip.objects.create(employee_id=uuid.uuid4(), pay_group=g, period_start=PS, period_end=PE)
        _line(slip, "basic", "earning", "50000")
        _line(slip, "lop", "deduction", "2000")     # mandatory deduction → subtracts
        _line(slip, "loan", "deduction", "10000")    # financing → excluded
        _line(slip, "arrears", "earning", "5000")    # prior top-up → excluded
        # entitlement = 50000 − 2000 (loan + arrears ignored)
        assert entitlement_of(slip) == Decimal("48000")
