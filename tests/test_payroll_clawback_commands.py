import uuid
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.enums import ClawbackStatus
from easybiz.modules.payroll.models import ClawbackObligation

from tests.test_payroll_arrears import _setup, _paid_october

ACTOR = uuid.uuid4()


def _pending(emp, source_id, amount="10000"):
    return ClawbackObligation.objects.create(
        employee_id=emp.id, source_payslip_id=source_id, amount=Decimal(amount), balance=Decimal(amount),
        status=ClawbackStatus.PENDING_APPROVAL.value, number="CB-1")


def test_approve_activates_and_sets_instalment(synced, provision):
    tenant = provision(slug="cbc1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        cb = _pending(emp, uuid.uuid4())
        commands.approve_clawback(cb.id, Decimal("3000"), ACTOR)
        cb.refresh_from_db()
        assert cb.status == ClawbackStatus.ACTIVE and cb.instalment == Decimal("3000") and cb.approved_by == ACTOR


def test_approve_rejects_bad_instalment(synced, provision):
    tenant = provision(slug="cbc2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        cb = _pending(emp, uuid.uuid4(), "10000")
        for bad in (Decimal("0"), Decimal("-1"), Decimal("10001")):
            with pytest.raises(PayrollError):
                commands.approve_clawback(cb.id, bad, ACTOR)


def test_approve_rejects_non_pending(synced, provision):
    tenant = provision(slug="cbc3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        cb = _pending(emp, uuid.uuid4())
        cb.status = ClawbackStatus.ACTIVE.value
        cb.save(update_fields=["status"])
        with pytest.raises(PayrollError):
            commands.approve_clawback(cb.id, Decimal("3000"), ACTOR)


def test_cancel_forgives_and_corrects_baseline(synced, provision):
    tenant = provision(slug="cbc4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp, s = _setup()
        src = _paid_october(emp, g, basic="50000")  # paid 50,000, settled None -> entitlement 50,000
        cb = _pending(emp, src.id, "10000")
        commands.cancel_clawback(cb.id, ACTOR)
        cb.refresh_from_db()
        src.refresh_from_db()
        assert cb.status == ClawbackStatus.CANCELLED
        # forgiven: baseline corrected to the recomputed shadow (still 50,000, no back-date here)
        assert src.settled_entitlement == Decimal("50000.00")
