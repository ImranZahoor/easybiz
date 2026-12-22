import uuid
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django_tenants.utils import tenant_context

from easybiz.modules.payroll.enums import ClawbackStatus
from easybiz.modules.payroll.models import ClawbackObligation


def _row(employee_id, source_id, status=ClawbackStatus.PENDING_APPROVAL.value, amount="5000"):
    return ClawbackObligation.objects.create(
        employee_id=employee_id, source_payslip_id=source_id, amount=Decimal(amount),
        balance=Decimal(amount), status=status)


def test_clawback_defaults(synced, provision):
    tenant = provision(slug="cb1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        row = _row(uuid.uuid4(), uuid.uuid4())
        assert row.status == ClawbackStatus.PENDING_APPROVAL and row.instalment == Decimal("0")
        assert row.balance == Decimal("5000.0000")


def test_open_clawback_unique_per_source(synced, provision):
    tenant = provision(slug="cb2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        src = uuid.uuid4()
        _row(uuid.uuid4(), src, ClawbackStatus.ACTIVE.value)
        with pytest.raises(IntegrityError):
            with transaction.atomic():
                _row(uuid.uuid4(), src, ClawbackStatus.PENDING_APPROVAL.value)


def test_closed_clawback_allowed_alongside_open(synced, provision):
    tenant = provision(slug="cb3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        src = uuid.uuid4()
        _row(uuid.uuid4(), src, ClawbackStatus.CLOSED.value)
        _row(uuid.uuid4(), src, ClawbackStatus.ACTIVE.value)  # no clash — only one OPEN
        assert ClawbackObligation.objects.filter(source_payslip_id=src).count() == 2
