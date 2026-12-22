import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.payroll.enums import CarryForwardStatus
from easybiz.modules.payroll.models import DeductionCarryForward, PayComponent, PayGroup


def test_new_fields_default_to_todays_behavior(synced, provision):
    tenant = provision(slug="fs1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = PayGroup.objects.create(code="m", name="M")
        assert g.min_net == Decimal("0")
        c = PayComponent.objects.create(code="x", name="X", kind="deduction", method="fixed",
                                        config={"amount": "1"}, effective_from=date(2020, 1, 1))
        assert c.deferrable is False and c.deferral_priority == 100


def test_carry_forward_row_roundtrip(synced, provision):
    tenant = provision(slug="fs2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        row = DeductionCarryForward.objects.create(
            employee_id=uuid.uuid4(), component_code="insurance", source_payslip_id=uuid.uuid4(),
            original_amount=Decimal("500"), balance=Decimal("500"), status=CarryForwardStatus.OPEN.value)
        assert row.status == "open" and row.balance == Decimal("500.0000")
