import uuid
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.enums import LoanStatus
from easybiz.modules.payroll.models import EmployeeLoan, PayGroup


def test_loan_defaults_active(synced, provision):
    tenant = provision(slug="lnm1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        loan = EmployeeLoan.objects.create(
            employee_id=uuid.uuid4(), principal=Decimal("50000"), installment=Decimal("10000"),
            balance=Decimal("50000"), number="LN-1",
        )
        assert loan.status == LoanStatus.ACTIVE and loan.balance == Decimal("50000.0000")


def test_paygroup_max_deduction_default(synced, provision):
    tenant = provision(slug="lnm2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = PayGroup.objects.create(code="m", name="M")
        assert g.max_deduction_pct == Decimal("1.00")
