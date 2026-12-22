import uuid
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.engine import compute_payslip, entitlement_of
from easybiz.modules.payroll.enums import ClawbackStatus
from easybiz.modules.payroll.models import ClawbackObligation

from tests.test_payroll_floor import _setup, _line, PS, PE


def _active(emp, instalment, balance):
    return ClawbackObligation.objects.create(
        employee_id=emp.id, source_payslip_id=uuid.uuid4(), amount=Decimal(balance),
        instalment=Decimal(instalment), balance=Decimal(balance), status=ClawbackStatus.ACTIVE.value,
        number="CB-1")


def test_clawback_recovered_by_instalment(synced, provision):
    tenant = provision(slug="cbe1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        cb = _active(emp, "3000", "10000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "clawback").amount == Decimal("3000.00") and slip.net == Decimal("57000.00")
        cb.refresh_from_db()
        assert cb.balance == Decimal("10000.0000")  # compute never writes the balance


def test_clawback_capped_by_balance(synced, provision):
    tenant = provision(slug="cbe2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        _active(emp, "5000", "2000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "clawback").amount == Decimal("2000.00")


def test_clawback_deferred_by_floor(synced, provision):
    tenant = provision(slug="cbe3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="59000")  # only 1000 of room
        _active(emp, "3000", "10000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "clawback").amount == Decimal("1000.00") and slip.net == Decimal("59000.00")


def test_clawback_excluded_from_entitlement(synced, provision):
    tenant = provision(slug="cbe4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        _active(emp, "3000", "10000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert entitlement_of(slip) == Decimal("60000.00")  # clawback line not subtracted


def test_no_active_clawback_matches_baseline(synced, provision):
    tenant = provision(slug="cbe5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "clawback") is None and slip.net == Decimal("60000.00")
