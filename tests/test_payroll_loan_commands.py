import uuid
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands, queries
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.enums import LoanStatus
from easybiz.modules.payroll.types import CreateLoanParams, CreatePayGroupParams

ACTOR = uuid.uuid4()


def _loan(**over):
    base = dict(actor_id=ACTOR, employee_id=uuid.uuid4(), principal=Decimal("50000"), installment=Decimal("10000"))
    return CreateLoanParams(**{**base, **over})


def test_create_loan_sets_balance_active_number(synced, provision):
    tenant = provision(slug="lc1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        loan = commands.create_loan(_loan())
        assert loan.balance == Decimal("50000.0000") and loan.status == LoanStatus.ACTIVE and loan.number.startswith("LN-")


def test_create_loan_rejects_nonpositive(synced, provision):
    tenant = provision(slug="lc4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(PayrollError):
            commands.create_loan(_loan(installment=Decimal("0")))
        with pytest.raises(PayrollError):
            commands.create_loan(_loan(principal=Decimal("0")))


def test_close_loan(synced, provision):
    tenant = provision(slug="lc2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        loan = commands.create_loan(_loan())
        commands.close_loan(loan.id, ACTOR)
        assert queries.loan(loan.id).status == LoanStatus.CLOSED


def test_pay_group_cap_validation(synced, provision):
    tenant = provision(slug="lc3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(PayrollError):
            commands.create_pay_group(CreatePayGroupParams(actor_id=ACTOR, code="m", name="M", max_deduction_pct=Decimal("1.5")))
        g = commands.create_pay_group(CreatePayGroupParams(actor_id=ACTOR, code="m2", name="M2", max_deduction_pct=Decimal("0.5")))
        assert g.max_deduction_pct == Decimal("0.50")
