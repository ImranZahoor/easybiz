import uuid
from datetime import date

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.models import PayComponent
from easybiz.modules.payroll.seed import seed_defaults
from easybiz.modules.payroll.types import CreateComponentParams


def test_carryforward_marker_seeded(synced, provision):
    tenant = provision(slug="cfs1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        seed_defaults()  # idempotent
        m = PayComponent.objects.get(code="carryforward")
        # deferrability + defer-priority are the engine's (CARRYFORWARD_DEFER_PRIORITY); the marker is a plain label
        assert m.kind == "deduction" and m.method == "fixed"


def test_carryforward_is_reserved(synced, provision):
    tenant = provision(slug="cfs2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(PayrollError):
            commands.create_component(CreateComponentParams(
                actor_id=uuid.uuid4(), code="carryforward", name="X", kind="deduction",
                method="fixed", config={"amount": "0"}, effective_from=date(2020, 1, 1)))
