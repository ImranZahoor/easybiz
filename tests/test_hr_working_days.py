import datetime
from decimal import Decimal

import pytest
from django_tenants.utils import tenant_context

from easybiz.modules.hr import queries
from easybiz.modules.hr.commands import HrError
from easybiz.modules.hr.models import Calendar, Holiday


def _mk_calendar(weekend_days=None, **over):
    body = {"code": "MAIN", "name": "Main", "weekend_days": weekend_days or [5, 6]}
    body.update(over)
    return Calendar.objects.create(**body)


def test_mon_to_fri_counts_five(synced, provision):
    tenant = provision("hrwd1", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        result = queries.working_days(
            calendar, datetime.date(2026, 12, 7), datetime.date(2026, 12, 11)
        )
        assert result == Decimal("5")


def test_span_crossing_weekend_excludes_sat_sun(synced, provision):
    tenant = provision("hrwd2", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        # Fri 2026-12-11 .. Mon 2026-12-14: Fri, Mon count; Sat/Sun excluded = 2
        result = queries.working_days(
            calendar, datetime.date(2026, 12, 11), datetime.date(2026, 12, 14)
        )
        assert result == Decimal("2")


def test_holiday_inside_span_excluded(synced, provision):
    tenant = provision("hrwd3", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        Holiday.objects.create(calendar=calendar, date=datetime.date(2026, 12, 9), name="Hol")
        # Mon-Fri (5 working days) minus the Wed holiday = 4
        result = queries.working_days(
            calendar, datetime.date(2026, 12, 7), datetime.date(2026, 12, 11)
        )
        assert result == Decimal("4")


def test_span_entirely_weekend_is_zero(synced, provision):
    tenant = provision("hrwd4", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        result = queries.working_days(
            calendar, datetime.date(2026, 12, 12), datetime.date(2026, 12, 13)
        )
        assert result == Decimal("0")


def test_span_entirely_holiday_is_zero(synced, provision):
    tenant = provision("hrwd5", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        Holiday.objects.create(calendar=calendar, date=datetime.date(2026, 12, 7), name="Hol")
        result = queries.working_days(
            calendar, datetime.date(2026, 12, 7), datetime.date(2026, 12, 7)
        )
        assert result == Decimal("0")


def test_half_day_flags_on_three_day_span(synced, provision):
    tenant = provision("hrwd6", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        # Mon-Wed = 3 working days; start_half + end_half -> 2.0
        result = queries.working_days(
            calendar,
            datetime.date(2026, 12, 7),
            datetime.date(2026, 12, 9),
            start_half=True,
            end_half=True,
        )
        assert result == Decimal("2.0")


def test_half_flag_on_weekend_endpoint_does_not_subtract(synced, provision):
    tenant = provision("hrwd7", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        # Sat 2026-12-12 .. Mon 2026-12-14: Sat excluded, Sun excluded, Mon counts = 1.
        # start_half on the Sat (non-counted) endpoint must not subtract.
        result = queries.working_days(
            calendar,
            datetime.date(2026, 12, 12),
            datetime.date(2026, 12, 14),
            start_half=True,
        )
        assert result == Decimal("1")


def test_end_before_start_raises(synced, provision):
    tenant = provision("hrwd8", modules=("hr",))
    with tenant_context(tenant):
        calendar = _mk_calendar()
        with pytest.raises(HrError):
            queries.working_days(
                calendar, datetime.date(2026, 12, 11), datetime.date(2026, 12, 7)
            )
