import uuid
from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands, queries
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.formula import FormulaError
from easybiz.modules.payroll.types import (
    CreateComponentParams,
    CreatePayGroupParams,
    CreateSalaryParams,
    CreateStructureParams,
    StructureComponentIn,
)

FROM = date(2020, 1, 1)
ACTOR = uuid.uuid4()


def _component(**over):
    base = dict(
        actor_id=ACTOR, code="basic", name="Basic", kind="earning", method="fixed",
        config={"amount": "50000"}, effective_from=FROM,
    )
    return CreateComponentParams(**{**base, **over})


def test_create_component_and_duplicate(synced, provision):
    tenant = provision(slug="sc1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        c = commands.create_component(_component())
        assert c.code == "basic"
        with pytest.raises(PayrollError):
            commands.create_component(_component(config={"amount": "1"}))


def test_create_component_rejects_cycle_formula(synced, provision):
    tenant = provision(slug="sc2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(FormulaError):
            commands.create_component(_component(code="x", method="formula", config={"formula": "x + 1"}))


def test_structure_orders_components(synced, provision):
    tenant = provision(slug="sc3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        s = commands.create_structure(CreateStructureParams(
            actor_id=ACTOR, code="staff", name="Staff", effective_from=FROM,
            components=[
                StructureComponentIn(component_code="hra", order=1),
                StructureComponentIn(component_code="basic", order=0),
            ],
        ))
        assert [r.component_code for r in queries.structure_components(s)] == ["basic", "hra"]


def test_create_pay_group_and_salary(synced, provision):
    tenant = provision(slug="sc4", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = commands.create_pay_group(CreatePayGroupParams(actor_id=ACTOR, code="m", name="Monthly"))
        s = commands.create_structure(CreateStructureParams(actor_id=ACTOR, code="staff", name="Staff", effective_from=FROM))
        sal = commands.create_salary(CreateSalaryParams(
            actor_id=ACTOR, employee_id=uuid.uuid4(), effective_from=FROM, amount=Decimal("50000"),
            structure_id=s.id, pay_group_id=g.id, payment_method="cash",
        ))
        assert sal.pay_group_id == g.id and sal.payment_method == "cash"
