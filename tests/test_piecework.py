import uuid
from datetime import date
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.contracts import PieceworkProvider
from easybiz.core.errors import DomainError
from easybiz.core.kernel import capabilities
from easybiz.modules.piecework import commands, queries

ACTOR = uuid.uuid4()
PS, PE = date(2025, 7, 1), date(2025, 7, 31)


def test_operation_effective_dated_rate(synced, provision):
    tenant = provision(slug="pw1", modules=("piecework",))
    with tenant_context(tenant):
        commands.create_operation("stitch", "Stitch collar", "5.00", date(2025, 1, 1), actor_id=ACTOR)
        commands.create_operation("stitch", "Stitch collar", "7.00", date(2025, 6, 1), actor_id=ACTOR)
        assert queries.effective_operation("stitch", date(2025, 3, 1)).rate == Decimal("5.00")
        assert queries.effective_operation("stitch", date(2025, 7, 1)).rate == Decimal("7.00")
        assert queries.effective_operation("stitch", date(2024, 1, 1)) is None  # before first rate


def test_operation_dupe_date_409_and_code_immutable(synced, provision):
    tenant = provision(slug="pw2", modules=("piecework",))
    with tenant_context(tenant):
        op = commands.create_operation("hem", "Hem", "3", date(2025, 1, 1), actor_id=ACTOR)
        with pytest.raises(DomainError):
            commands.create_operation("hem", "Hem", "4", date(2025, 1, 1), actor_id=ACTOR)  # same date
        with pytest.raises(DomainError):
            commands.update_operation(op.id, {"code": "hem2"}, actor_id=ACTOR)  # code immutable


def test_log_production_idempotent(synced, provision):
    tenant = provision(slug="pw3", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        a = commands.log_production(emp, "stitch", "10", date(2025, 7, 1), actor_id=ACTOR, source_key="k1")
        b = commands.log_production(emp, "stitch", "10", date(2025, 7, 1), actor_id=ACTOR, source_key="k1")
        assert a.id == b.id and len(queries.list_production(emp)) == 1  # replayed key not double-counted


def test_piece_pay_sums_quantity_times_effective_rate(synced, provision):
    tenant = provision(slug="pw4", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.create_operation("stitch", "Stitch", "7", date(2025, 6, 1), actor_id=ACTOR)  # rate rise
        commands.log_production(emp, "stitch", "10", date(2025, 3, 1), actor_id=ACTOR)  # @5 = 50
        commands.log_production(emp, "stitch", "20", date(2025, 7, 1), actor_id=ACTOR)  # @7 = 140
        # rate is the one effective at each entry's work_date
        assert queries.piece_pay(emp, date(2025, 1, 1), date(2025, 12, 31)) == Decimal("190")
        assert queries.piece_pay(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("140")
        assert queries.piece_pay(uuid.uuid4(), date(2025, 1, 1), date(2025, 12, 31)) == Decimal("0")  # no production


def test_retired_operation_still_pays_logged_work(synced, provision):
    tenant = provision(slug="pw6", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        op = commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.log_production(emp, "stitch", "10", date(2025, 3, 1), actor_id=ACTOR)  # @5 = 50
        commands.update_operation(op.id, {"is_active": False}, actor_id=ACTOR)  # retire the operation
        # retiring the catalog entry must not silently zero already-logged production
        assert queries.piece_pay(emp, date(2025, 1, 1), date(2025, 12, 31)) == Decimal("50")


def test_worked_hours_sums_over_window(synced, provision):
    tenant = provision(slug="pw7", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.log_worked_hours(emp, date(2025, 7, 1), "8", "2", actor_id=ACTOR)
        commands.log_worked_hours(emp, date(2025, 7, 2), "7.5", "0", actor_id=ACTOR)
        commands.log_worked_hours(uuid.uuid4(), date(2025, 7, 2), "8", "3", actor_id=ACTOR)  # other worker
        assert queries.worked_hours(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("15.50")
        assert queries.overtime_hours(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("2.00")
        assert queries.worked_hours(emp, date(2025, 7, 2), date(2025, 7, 2)) == Decimal("7.50")  # date filter


def test_log_worked_hours_idempotent(synced, provision):
    tenant = provision(slug="pw8", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        a = commands.log_worked_hours(emp, date(2025, 7, 1), "8", "1", actor_id=ACTOR, source_key="wh1")
        b = commands.log_worked_hours(emp, date(2025, 7, 1), "8", "1", actor_id=ACTOR, source_key="wh1")
        assert a.id == b.id and len(queries.list_worked_hours(emp)) == 1


def test_piece_pay_nets_rejections(synced, provision):
    tenant = provision(slug="pw9", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.create_operation("stitch", "Stitch", "7", date(2025, 6, 1), actor_id=ACTOR)  # rate rise
        commands.log_production(emp, "stitch", "100", date(2025, 3, 1), actor_id=ACTOR)  # @5 = 500
        commands.log_production(emp, "stitch", "100", date(2025, 7, 1), actor_id=ACTOR)  # @7 = 700
        commands.log_rejection(emp, "stitch", "30", date(2025, 3, 1), "holes", actor_id=ACTOR)  # -30@5 = -150
        commands.log_rejection(emp, "stitch", "10", date(2025, 7, 1), actor_id=ACTOR)  # -10@7 = -70
        assert queries.piece_pay(emp, date(2025, 1, 1), date(2025, 12, 31)) == Decimal("980")  # 1200 - 220


def test_piece_pay_clamps_at_zero_when_rejects_exceed_production(synced, provision):
    tenant = provision(slug="pw10", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.log_production(emp, "stitch", "10", date(2025, 7, 1), actor_id=ACTOR)
        commands.log_rejection(emp, "stitch", "50", date(2025, 7, 1), actor_id=ACTOR)  # absurd, but must not go negative
        assert queries.piece_pay(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("0")


def test_delete_rejection_restores_pay(synced, provision):
    tenant = provision(slug="pw11", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.log_production(emp, "stitch", "100", date(2025, 7, 1), actor_id=ACTOR)
        r = commands.log_rejection(emp, "stitch", "30", date(2025, 7, 1), actor_id=ACTOR)
        assert queries.piece_pay(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("350")
        commands.delete_rejection(r.id, actor_id=ACTOR)  # rework passed
        assert queries.piece_pay(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("500")


def test_team_equal_split_includes_team_only_member(synced, provision):
    tenant = provision(slug="pwt1", modules=("piecework",))
    with tenant_context(tenant):
        a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "3", date(2025, 1, 1), actor_id=ACTOR)
        team = commands.create_team("line1", "Line 1", actor_id=ACTOR)  # equal by default
        for emp in (a, b, c):
            commands.add_team_member(team.id, emp, date(2025, 1, 1), actor_id=ACTOR)
        commands.log_team_production(team.id, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 300×3 = 900
        # c has no individual production at all — must still get an equal share
        assert queries.piece_pay(a, PS, PE) == Decimal("300")
        assert queries.piece_pay(c, PS, PE) == Decimal("300")


def test_team_hours_weighted_split(synced, provision):
    tenant = provision(slug="pwt2", modules=("piecework",))
    with tenant_context(tenant):
        a, b = uuid.uuid4(), uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "3", date(2025, 1, 1), actor_id=ACTOR)
        team = commands.create_team("line2", "Line 2", "hours_weighted", actor_id=ACTOR)
        commands.add_team_member(team.id, a, date(2025, 1, 1), actor_id=ACTOR)
        commands.add_team_member(team.id, b, date(2025, 1, 1), actor_id=ACTOR)
        commands.log_team_production(team.id, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 900 total
        commands.log_worked_hours(a, date(2025, 7, 10), "120", actor_id=ACTOR)  # 3/4
        commands.log_worked_hours(b, date(2025, 7, 10), "40", actor_id=ACTOR)   # 1/4
        assert queries.piece_pay(a, PS, PE) == Decimal("675")  # 900 × 120/160
        assert queries.piece_pay(b, PS, PE) == Decimal("225")  # 900 × 40/160


def test_team_hours_weighted_falls_back_to_equal_when_no_hours(synced, provision):
    tenant = provision(slug="pwt3", modules=("piecework",))
    with tenant_context(tenant):
        a, b = uuid.uuid4(), uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "3", date(2025, 1, 1), actor_id=ACTOR)
        team = commands.create_team("line3", "Line 3", "hours_weighted", actor_id=ACTOR)
        commands.add_team_member(team.id, a, date(2025, 1, 1), actor_id=ACTOR)
        commands.add_team_member(team.id, b, date(2025, 1, 1), actor_id=ACTOR)
        commands.log_team_production(team.id, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 900, no hours logged
        assert queries.piece_pay(a, PS, PE) == Decimal("450") == queries.piece_pay(b, PS, PE)  # equal fallback


def test_team_share_adds_to_own_production(synced, provision):
    tenant = provision(slug="pwt4", modules=("piecework",))
    with tenant_context(tenant):
        a = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.log_production(a, "stitch", "100", date(2025, 7, 10), actor_id=ACTOR)  # own 500
        team = commands.create_team("line4", "Line 4", actor_id=ACTOR)
        commands.add_team_member(team.id, a, date(2025, 1, 1), actor_id=ACTOR)
        commands.log_team_production(team.id, "stitch", "100", date(2025, 7, 11), actor_id=ACTOR)  # team 500, 1 member
        assert queries.piece_pay(a, PS, PE) == Decimal("1000")  # 500 own + 500 team


def test_team_member_outside_period_excluded(synced, provision):
    tenant = provision(slug="pwt5", modules=("piecework",))
    with tenant_context(tenant):
        a, b = uuid.uuid4(), uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "3", date(2025, 1, 1), actor_id=ACTOR)
        team = commands.create_team("line5", "Line 5", actor_id=ACTOR)
        commands.add_team_member(team.id, a, date(2025, 1, 1), actor_id=ACTOR)
        m = commands.add_team_member(team.id, b, date(2025, 1, 1), actor_id=ACTOR)
        commands.end_team_member(m.id, date(2025, 6, 30), actor_id=ACTOR)  # b left before July
        commands.log_team_production(team.id, "stitch", "300", date(2025, 7, 10), actor_id=ACTOR)  # 900
        assert queries.piece_pay(a, PS, PE) == Decimal("900")  # only a is a member in July
        assert queries.piece_pay(b, PS, PE) == Decimal("0")


def test_end_team_member_rejects_date_before_start(synced, provision):
    import pytest
    from easybiz.core.errors import DomainError
    tenant = provision(slug="pwt6", modules=("piecework",))
    with tenant_context(tenant):
        team = commands.create_team("line6", "Line 6", actor_id=ACTOR)
        m = commands.add_team_member(team.id, uuid.uuid4(), date(2025, 3, 1), actor_id=ACTOR)
        with pytest.raises(DomainError):
            commands.end_team_member(m.id, date(2025, 1, 1), actor_id=ACTOR)  # before start


def test_unit_of_measure_pay_and_total_pieces(synced, provision):
    tenant = provision(slug="pwu1", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("pack", "Pack", "60", date(2025, 1, 1), unit="dozen", pieces_per_unit="12", actor_id=ACTOR)
        commands.log_production(emp, "pack", "5", date(2025, 7, 10), actor_id=ACTOR)  # 5 dozen × 60
        assert queries.piece_pay(emp, PS, PE) == Decimal("300")  # rate × qty, unchanged
        assert queries.total_pieces(emp, PS, PE) == Decimal("60")  # 5 × 12 pieces


def test_operation_defaults_to_piece_unit(synced, provision):
    tenant = provision(slug="pwu2", modules=("piecework",))
    with tenant_context(tenant):
        op = commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        assert op.unit == "piece" and op.pieces_per_unit == Decimal("1")


def test_piecework_provider_registered(synced, provision):
    tenant = provision(slug="pw5", modules=("piecework",))
    with tenant_context(tenant):
        emp = uuid.uuid4()
        commands.create_operation("stitch", "Stitch", "5", date(2025, 1, 1), actor_id=ACTOR)
        commands.log_production(emp, "stitch", "4", date(2025, 7, 10), actor_id=ACTOR)
        provider = capabilities.get(PieceworkProvider)
        assert provider.piece_pay(emp, date(2025, 7, 1), date(2025, 7, 31)) == Decimal("20")
