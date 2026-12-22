import uuid
from datetime import date
from decimal import Decimal

from django.db import transaction
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands
from easybiz.modules.payroll.engine import compute_payslip, detect_overpayments, entitlement_of
from easybiz.modules.payroll.enums import ClawbackStatus, PayslipStatus
from easybiz.modules.payroll.models import ClawbackObligation, EmployeeSalary, Payslip, PayslipLine

from tests.test_payroll_carryforward_lifecycle import _setup, _actors, _pay, NOV

ACTOR = uuid.uuid4()
OCT = (date(2026, 10, 1), date(2026, 10, 31))
DEC = (date(2026, 12, 1), date(2026, 12, 31))


def _paid_source(emp, g, entitlement):
    slip = Payslip.objects.create(employee_id=emp.id, pay_group=g, period_start=OCT[0], period_end=OCT[1],
                                  status=PayslipStatus.PAID.value, gross=Decimal(entitlement), net=Decimal(entitlement))
    PayslipLine.objects.create(payslip=slip, sequence=0, component_code="basic", component_version_id=uuid.uuid4(),
                               kind="earning", method="fixed", amount=Decimal(entitlement))
    return slip


def _active_cb(emp, source_id, amount, instalment):
    return ClawbackObligation.objects.create(
        employee_id=emp.id, source_payslip_id=source_id, amount=Decimal(amount), instalment=Decimal(instalment),
        balance=Decimal(amount), status=ClawbackStatus.ACTIVE.value, number=f"CB-{amount}")


def test_recover_via_markpaid_closes(synced, provision):
    tenant = provision(slug="cbl1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        src = _paid_source(emp, g, "60000")  # matches current entitlement -> no arrears interference
        cb = _active_cb(emp, src.id, "10000", "10000")  # recover in full
        submitter, approver = _actors(tenant, "cbl1")
        _pay(g, submitter, approver, NOV)
        cb.refresh_from_db(); src.refresh_from_db()
        assert cb.balance == Decimal("0.0000") and cb.status == ClawbackStatus.CLOSED
        assert src.settled_entitlement == Decimal("50000.00")  # 60000 baseline − 10000 recovered


def test_partial_recovery_carries_forward(synced, provision):
    tenant = provision(slug="cbl2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        src = _paid_source(emp, g, "60000")
        cb = _active_cb(emp, src.id, "10000", "3000")  # instalment 3000
        submitter, approver = _actors(tenant, "cbl2")
        _pay(g, submitter, approver, NOV)
        cb.refresh_from_db(); src.refresh_from_db()
        assert cb.balance == Decimal("7000.0000") and cb.status == ClawbackStatus.ACTIVE
        assert src.settled_entitlement == Decimal("57000.00")  # 60000 − 3000


def test_detect_approve_recover_converges(synced, provision):
    tenant = provision(slug="cbl3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        src = _paid_source(emp, g, "60000")  # paid 60000, settled None -> baseline 60000
        # back-dated cut: basic override 50000 from Oct -> shadow(Oct) = 50000, overpaid 10000
        s = EmployeeSalary.objects.filter(employee_id=emp.id).first().structure
        EmployeeSalary.objects.create(employee_id=emp.id, effective_from=OCT[0], structure=s, pay_group=g,
                                      amount=Decimal("50000"), overrides={"basic": {"amount": "50000"}})
        detect_overpayments(emp.id, NOV[0])
        cb = ClawbackObligation.objects.get(employee_id=emp.id)
        assert cb.amount == Decimal("10000.00")
        commands.approve_clawback(cb.id, Decimal("10000"), ACTOR)
        nov = compute_payslip(emp.id, g, NOV[0], NOV[1])
        nov.status = PayslipStatus.PAID.value
        nov.save(update_fields=["status"])
        with transaction.atomic():
            commands.recover_clawback(nov)
        cb.refresh_from_db(); src.refresh_from_db()
        assert cb.status == ClawbackStatus.CLOSED and src.settled_entitlement == Decimal("50000.00")
        # converged: a later scan finds nothing
        detect_overpayments(emp.id, DEC[0])
        assert ClawbackObligation.objects.filter(employee_id=emp.id).count() == 1


def test_overlapping_runs_do_not_double_recover(synced, provision):
    tenant = provision(slug="cbl4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        src = _paid_source(emp, g, "60000")
        cb = _active_cb(emp, src.id, "10000", "10000")
        nov = compute_payslip(emp.id, g, NOV[0], NOV[1])
        dec = compute_payslip(emp.id, g, DEC[0], DEC[1])  # both computed a 10000 clawback line
        for slip in (nov, dec):
            slip.status = PayslipStatus.PAID.value
            slip.save(update_fields=["status"])
        with transaction.atomic():
            commands.recover_clawback(nov)  # collects 10000, closes
        with transaction.atomic():
            commands.recover_clawback(dec)  # nothing left
        cb.refresh_from_db()
        assert cb.balance == Decimal("0.0000")
        dec.refresh_from_db()
        dec_line = next((l for l in dec.lines.all() if l.component_code == "clawback"), None)
        assert dec_line.amount == Decimal("0.00")  # trimmed at recovery
