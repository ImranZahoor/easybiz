import uuid
from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.enums import PayslipStatus
from easybiz.modules.payroll.models import PayComponent, PayGroup, Payslip, PayslipLine
from easybiz.modules.payroll.types import (
    CreateComponentParams,
    CreatePayGroupParams,
    UpdateComponentParams,
)

FROM = date(2020, 1, 1)
ACTOR = uuid.uuid4()


def _pg_params(min_net="0", max_pct="1.00"):
    return CreatePayGroupParams(actor_id=ACTOR, code="m", name="M",
                                min_net=Decimal(min_net), max_deduction_pct=Decimal(max_pct))


def _comp_params(cls=CreateComponentParams, deferrable=False, priority=100, name="Insurance", **extra):
    return cls(actor_id=ACTOR, code="ins", name=name, kind="deduction", method="fixed",
               config={"amount": "1000"}, deferrable=deferrable, deferral_priority=priority,
               effective_from=FROM, **extra)


def test_min_net_negative_rejected(synced, provision):
    tenant = provision(slug="su1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(PayrollError):
            commands.create_pay_group(_pg_params(min_net="-1"))


def test_min_net_persists(synced, provision):
    tenant = provision(slug="su2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = commands.create_pay_group(_pg_params(min_net="25000"))
        assert g.min_net == Decimal("25000")


def test_component_deferrable_persists(synced, provision):
    tenant = provision(slug="su3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        c = commands.create_component(_comp_params(deferrable=True, priority=50))
        assert c.deferrable is True and c.deferral_priority == 50


def _line_on(component, status, code="pg"):
    g = PayGroup.objects.create(code=code, name="PG")
    slip = Payslip.objects.create(employee_id=uuid.uuid4(), pay_group=g, period_start=FROM,
                                  period_end=FROM, status=status)
    PayslipLine.objects.create(payslip=slip, component_code=component.code, component_version_id=component.id,
                               kind=component.kind, method=component.method, amount=Decimal("1000"))


def _paid_line(component):
    _line_on(component, PayslipStatus.PAID.value)


def test_reclassify_frozen_once_paid(synced, provision):
    tenant = provision(slug="su4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        c = commands.create_component(_comp_params(deferrable=False))
        _paid_line(c)
        with pytest.raises(PayrollError):
            commands.update_component(_comp_params(UpdateComponentParams, deferrable=True, component_id=c.id))


def test_reclassify_frozen_once_computed_into_any_run(synced, provision):
    # A line stored at compute (payslip still 'computed') is never recomputed through submit/pay, so
    # flipping deferrable after it is computed would leave a stale classification -> must be frozen too.
    tenant = provision(slug="su4b", modules=("hr", "payroll"))
    with tenant_context(tenant):
        c = commands.create_component(_comp_params(deferrable=False))
        _line_on(c, PayslipStatus.COMPUTED.value)
        with pytest.raises(PayrollError):
            commands.update_component(_comp_params(UpdateComponentParams, deferrable=True, component_id=c.id))


def test_reclassify_allowed_when_no_paid_history(synced, provision):
    tenant = provision(slug="su5", modules=("hr", "payroll"))
    with tenant_context(tenant):
        c = commands.create_component(_comp_params(deferrable=False))
        updated = commands.update_component(_comp_params(UpdateComponentParams, deferrable=True, component_id=c.id))
        assert updated.deferrable is True


def test_non_classification_edit_allowed_when_paid(synced, provision):
    tenant = provision(slug="su6", modules=("hr", "payroll"))
    with tenant_context(tenant):
        c = commands.create_component(_comp_params(deferrable=True, priority=50))
        _paid_line(c)
        # same deferrable/priority, different name -> allowed
        updated = commands.update_component(
            _comp_params(UpdateComponentParams, deferrable=True, priority=50, component_id=c.id, name="Insurance v2"))
        assert updated.name == "Insurance v2"
