import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.contracts import ProductionProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.production import commands, queries

ACTOR = uuid.uuid4()
PS, PE = date(2025, 7, 1), date(2025, 7, 31)


def test_accepted_production_nets_rejections(synced, provision):
    tenant = provision(slug="prd1", modules=("production",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "piece", "1", actor_id=ACTOR)
        commands.log_production(emp, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)
        commands.log_rejection(emp, "stitch", "30", date(2025, 7, 10), "holes", actor_id=ACTOR)
        lines = queries.accepted_production(emp, PS, PE)
        assert len(lines) == 1 and lines[0].operation_code == "stitch" and lines[0].quantity == Decimal("70")


def test_team_production_by_org_unit(synced, provision):
    tenant = provision(slug="prd2", modules=("production",))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        commands.log_team_production(ou, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)
        commands.log_team_production(ou, "stitch", "100", date(2025, 7, 11), actor_id=ACTOR)
        lines = queries.team_production(ou, PS, PE)
        assert sum(l.quantity for l in lines) == Decimal("400")
        assert queries.team_production(uuid.uuid4(), PS, PE) == []  # other line


def test_team_production_nets_team_rejections(synced, provision):
    tenant = provision(slug="prd6", modules=("production",))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        commands.log_team_production(ou, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)
        commands.log_team_rejection(ou, "stitch", "50", date(2025, 7, 10), "defects", actor_id=ACTOR)
        lines = queries.team_production(ou, PS, PE)
        assert sum(l.quantity for l in lines) == Decimal("250")  # 300 − 50


def test_worked_hours_sums(synced, provision):
    tenant = provision(slug="prd3", modules=("production",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.log_worked_hours(emp, date(2025, 7, 1), "8", "2", "1", actor_id=ACTOR)
        commands.log_worked_hours(emp, date(2025, 7, 2), "7.5", "0", "0.5", actor_id=ACTOR)
        assert queries.worked_hours(emp, PS, PE) == Decimal("15.50")
        assert queries.overtime_hours(emp, PS, PE) == Decimal("2.00")
        assert queries.idle_hours(emp, PS, PE) == Decimal("1.50")


def test_idempotent_logs(synced, provision):
    tenant = provision(slug="prd4", modules=("production",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", actor_id=ACTOR)
        a = commands.log_production(emp, "stitch", "10", date(2025, 7, 1), actor_id=ACTOR, source_key="k1")
        b = commands.log_production(emp, "stitch", "10", date(2025, 7, 1), actor_id=ACTOR, source_key="k1")
        assert a.id == b.id and len(queries.list_production(emp)) == 1


def test_provider_registered(synced, provision):
    tenant = provision(slug="prd5", modules=("production",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", actor_id=ACTOR)
        commands.log_production(emp, "stitch", "40", date(2025, 7, 10), actor_id=ACTOR)
        provider = capabilities.get(ProductionProvider)
        lines = provider.accepted_production(emp, PS, PE)
        assert lines[0].quantity == Decimal("40")
