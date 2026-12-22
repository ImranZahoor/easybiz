from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.engine import arrears_for, compute_payslip, entitlement_of
from easybiz.modules.payroll.enums import PayslipStatus

from tests.test_payroll_floor import _setup, PS, PE

OCT_S, OCT_E = date(2026, 10, 1), date(2026, 10, 31)


def test_entitlement_of_excludes_deferrable(synced, provision):
    tenant = provision(slug="fle1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000", deduction=("30000", True, 100))
        slip = compute_payslip(emp.id, g, PS, PE)
        # deferrable deduction excluded both when deferred and at full -> entitlement is just gross
        assert entitlement_of(slip) == Decimal("60000.00")


def test_deferring_structure_deduction_creates_no_arrears(synced, provision):
    tenant = provision(slug="fle2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g, emp = _setup(min_net="50000", deduction=("30000", True, 100))
        oct_slip = compute_payslip(emp.id, g, OCT_S, OCT_E)
        oct_slip.status = PayslipStatus.PAID.value
        oct_slip.save(update_fields=["status"])
        # the deferral is pure timing; recomputed entitlement must match the baseline -> no arrears
        _records, total = arrears_for(emp.id, PS, PS)
        assert total == Decimal("0")
