import uuid
from datetime import date
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django_tenants.utils import tenant_context

from easybiz.modules.payroll.enums import PaymentMethod, PayRunStatus, PayslipStatus
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayGroup,
    PayRun,
    Payslip,
    SalaryStructure,
)

FROM = date(2020, 1, 1)
PS, PE = date(2026, 11, 1), date(2026, 11, 30)


def _group():
    return PayGroup.objects.create(code="m", name="M")


def test_payrun_defaults_and_unique(synced, provision):
    tenant = provision(slug="prm1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = _group()
        run = PayRun.objects.create(pay_group=g, period_start=PS, period_end=PE, number="PR-1")
        assert run.status == PayRunStatus.DRAFT
        with pytest.raises(IntegrityError):
            with transaction.atomic():
                PayRun.objects.create(pay_group=g, period_start=PS, period_end=PE, number="PR-2")


def test_payslip_run_link_and_payment_method(synced, provision):
    tenant = provision(slug="prm2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = _group()
        run = PayRun.objects.create(pay_group=g, period_start=PS, period_end=PE, number="PR-1")
        slip = Payslip.objects.create(
            employee_id=uuid.uuid4(), pay_group=g, period_start=PS, period_end=PE,
            pay_run=run, payment_method=PaymentMethod.CASH, status=PayslipStatus.PAID, number="PS-1",
        )
        assert slip.pay_run_id == run.id
        assert run.payslips.count() == 1
        assert slip.payment_method == PaymentMethod.CASH and slip.status == PayslipStatus.PAID


def test_employee_salary_group_and_method(synced, provision):
    tenant = provision(slug="prm3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = _group()
        s = SalaryStructure.objects.create(code="staff", name="Staff", effective_from=FROM)
        sal = EmployeeSalary.objects.create(
            employee_id=uuid.uuid4(), effective_from=FROM, structure=s, amount=Decimal("50000"),
            pay_group=g, payment_method=PaymentMethod.BANK_TRANSFER,
        )
        assert sal.pay_group_id == g.id and sal.payment_method == PaymentMethod.BANK_TRANSFER
