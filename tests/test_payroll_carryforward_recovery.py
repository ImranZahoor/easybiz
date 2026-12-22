import uuid
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.enums import CarryForwardStatus
from easybiz.modules.payroll.models import DeductionCarryForward

from tests.test_payroll_floor import _setup, _line, PS, PE


def _open_row(emp, balance):
    return DeductionCarryForward.objects.create(
        employee_id=emp.id, component_code="ins", source_payslip_id=uuid.uuid4(),
        original_amount=Decimal(balance), balance=Decimal(balance), status=CarryForwardStatus.OPEN.value)


def test_open_ledger_recovered_next_period(synced, provision):
    tenant = provision(slug="cfr1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        row = _open_row(emp, "5000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "carryforward").amount == Decimal("5000.00") and slip.net == Decimal("55000.00")
        row.refresh_from_db()
        assert row.balance == Decimal("5000.0000")  # compute never writes the ledger


def test_recovery_itself_defers_under_floor(synced, provision):
    tenant = provision(slug="cfr2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="58000")  # floor leaves only 2000 of room
        _open_row(emp, "5000")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "carryforward").amount == Decimal("2000.00") and slip.net == Decimal("58000.00")


def test_no_recovery_line_when_no_open_rows(synced, provision):
    tenant = provision(slug="cfr3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="0")
        slip = compute_payslip(emp.id, g, PS, PE)
        assert _line(slip, "carryforward") is None and slip.net == Decimal("60000.00")
