import uuid
from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.contracts import PieceworkProvider
from easybiz.core.errors import DomainError
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework import commands as pw, queries
from easybiz.modules.production import commands as prod

ACTOR = uuid.uuid4()
PS, PE = date(2025, 7, 1), date(2025, 7, 31)


def _employee(org_unit_id=None, no="E1"):
    from easybiz.modules.hr.models import Employee
    return Employee.objects.create(employee_no=no, first_name=no, last_name="W",
                                   hire_date=date(2024, 1, 1), org_unit_id=org_unit_id)


def test_rate_effective_dated_and_dup(synced, provision):
    tenant = provision(slug="pw1", modules=("production", "piecework"))
    with tenant_context(tenant):
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        pw.create_rate("stitch", "7", date(2025, 6, 1), actor_id=ACTOR)
        with pytest.raises(DomainError):
            pw.create_rate("stitch", "9", date(2025, 1, 1), actor_id=ACTOR)  # dup (code, date)
        rates = [r for r in queries.list_rates() if r.operation_code == "stitch"]
        assert [r.rate for r in rates] == [Decimal("7"), Decimal("5")]  # newest-effective first


def test_piece_pay_own_output(synced, provision):
    tenant = provision(slug="pw2", modules=("production", "piecework"))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)
        assert queries.piece_pay(emp, PS, PE) == Decimal("500")


def test_piece_pay_nets_rejections(synced, provision):
    tenant = provision(slug="pw3", modules=("production", "piecework"))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)
        prod.log_rejection(emp, "stitch", "30", date(2025, 7, 10), actor_id=ACTOR)
        assert queries.piece_pay(emp, PS, PE) == Decimal("350")


def test_piece_pay_values_at_rate_effective_on_work_date(synced, provision):
    tenant = provision(slug="pw4", modules=("production", "piecework"))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        pw.create_rate("stitch", "7", date(2025, 6, 1), actor_id=ACTOR)
        prod.log_production(emp, "stitch", "100", date(2025, 3, 1), actor_id=ACTOR)  # @5 = 500
        prod.log_production(emp, "stitch", "100", date(2025, 7, 1), actor_id=ACTOR)  # @7 = 700
        assert queries.piece_pay(emp, PS, PE) == Decimal("700")  # July window, only the @7 entry
        assert queries.piece_pay(emp, date(2025, 1, 1), date(2025, 12, 31)) == Decimal("1200")


def test_team_share_equal_by_org_unit(synced, provision):
    tenant = provision(slug="pw5", modules=("production", "piecework", "hr"))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        a, b = _employee(ou, "A"), _employee(ou, "B")
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_team_production(ou, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 1500 team, 2 members
        assert queries.piece_pay(a.id, PS, PE) == Decimal("750")
        assert queries.piece_pay(b.id, PS, PE) == Decimal("750")


def test_team_share_hours_weighted(synced, provision):
    tenant = provision(slug="pw6", modules=("production", "piecework", "hr"))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        a, b = _employee(ou, "A"), _employee(ou, "B")
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        pw.set_line_split(ou, "hours_weighted", actor_id=ACTOR)
        prod.log_team_production(ou, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 1500 team
        prod.log_worked_hours(a.id, date(2025, 7, 10), "120", actor_id=ACTOR)  # 3/4
        prod.log_worked_hours(b.id, date(2025, 7, 10), "40", actor_id=ACTOR)   # 1/4
        assert queries.piece_pay(a.id, PS, PE) == Decimal("1125")
        assert queries.piece_pay(b.id, PS, PE) == Decimal("375")


def test_team_rejection_lowers_member_shares(synced, provision):
    tenant = provision(slug="pw10", modules=("production", "piecework", "hr"))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        a, b = _employee(ou, "A"), _employee(ou, "B")
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_team_production(ou, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 1500
        prod.log_team_rejection(ou, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)   # -500 → net 1000
        assert queries.piece_pay(a.id, PS, PE) == Decimal("500")  # 1000 / 2
        assert queries.piece_pay(b.id, PS, PE) == Decimal("500")


def test_own_plus_team_additive(synced, provision):
    tenant = provision(slug="pw7", modules=("production", "piecework", "hr"))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        a = _employee(ou, "A")
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(a.id, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)  # own 500
        prod.log_team_production(ou, "stitch", "100", date(2025, 7, 11), actor_id=ACTOR)  # 500 team, 1 member
        assert queries.piece_pay(a.id, PS, PE) == Decimal("1000")


def test_team_shares_reconcile_when_a_member_left_mid_period(synced, provision):
    """A member terminated before period end drops out of the split; the remaining members' shares
    still sum to exactly the team pool (no over-allocation)."""
    tenant = provision(slug="pw9", modules=("production", "piecework", "hr"))
    with tenant_context(tenant):
        ou = uuid.uuid4()
        a, b = _employee(ou, "A"), _employee(ou, "B")
        left = _employee(ou, "C")
        left.termination_date = date(2025, 6, 15); left.status = "terminated"; left.save()
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_team_production(ou, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 1500 pool
        # active members at period end are A and B → 750 each; the leaver gets nothing
        assert queries.piece_pay(a.id, PS, PE) == Decimal("750")
        assert queries.piece_pay(b.id, PS, PE) == Decimal("750")
        assert queries.piece_pay(left.id, PS, PE) == Decimal("0")
        # shares reconcile to the pool, not 3 × 500 = 1500 + an extra 500
        assert queries.piece_pay(a.id, PS, PE) + queries.piece_pay(b.id, PS, PE) == Decimal("1500")


def test_provider_registered(synced, provision):
    tenant = provision(slug="pw8", modules=("production", "piecework"))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        pw.create_rate("stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        prod.log_production(emp, "stitch", "4", date(2025, 7, 10), actor_id=ACTOR)
        assert capabilities.get(PieceworkProvider).piece_pay(emp, PS, PE) == Decimal("20")
