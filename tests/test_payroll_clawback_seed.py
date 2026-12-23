import uuid
from datetime import date

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.numbering import service as numbering
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.commands import PayrollError
from easybiz.modules.payroll.models import PayComponent
from easybiz.modules.payroll.seed import seed_defaults
from easybiz.modules.payroll.types import CreateComponentParams


def test_clawback_marker_seeded(synced, provision):
    tenant = provision(slug="cbs1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        seed_defaults()
        m = PayComponent.objects.get(code="clawback")
        assert m.kind == "deduction" and m.method == "fixed"


def test_clawback_reserved(synced, provision):
    tenant = provision(slug="cbs2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        with pytest.raises(PayrollError):
            commands.create_component(CreateComponentParams(
                actor_id=uuid.uuid4(), code="clawback", name="X", kind="deduction",
                method="fixed", config={"amount": "0"}, effective_from=date(2020, 1, 1)))


def test_clawback_sequence_registered(synced, provision):
    tenant = provision(slug="cbs3", modules=("hr", "payroll"))
    with tenant_context(tenant):
        assert numbering.next_number("payroll_clawback").startswith("CB-")
