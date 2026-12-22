import uuid
from datetime import date

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.enums import PaymentMethod, PayRunStatus
from easybiz.modules.payroll.models import PayGroup, PayRun, Payslip

PS, PE = date(2026, 11, 1), date(2026, 11, 30)
ACTOR = uuid.uuid4()


def _slip(status):
    g = PayGroup.objects.create(code="m", name="M")
    run = PayRun.objects.create(pay_group=g, period_start=PS, period_end=PE, status=status)
    return Payslip.objects.create(employee_id=uuid.uuid4(), pay_group=g, period_start=PS, period_end=PE,
                                  pay_run=run, payment_method=PaymentMethod.BANK_TRANSFER.value)


def test_override_on_draft_run(synced, provision):
    tenant = provision(slug="pm1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        slip = _slip(PayRunStatus.DRAFT.value)
        commands.set_payslip_payment_method(slip.id, "cash", ACTOR)
        slip.refresh_from_db()
        assert slip.payment_method == PaymentMethod.CASH


def test_override_blocked_once_not_draft(synced, provision):
    tenant = provision(slug="pm2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        slip = _slip(PayRunStatus.PAID.value)
        with pytest.raises(PayrollError):
            commands.set_payslip_payment_method(slip.id, "cash", ACTOR)


def test_invalid_method_rejected(synced, provision):
    tenant = provision(slug="pm3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        slip = _slip(PayRunStatus.DRAFT.value)
        with pytest.raises(PayrollError):
            commands.set_payslip_payment_method(slip.id, "bitcoin", ACTOR)
