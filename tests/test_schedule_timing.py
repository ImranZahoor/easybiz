from datetime import datetime, timezone as dt_tz

from easybiz.core.notifications.scheduling import compute_next_run


def test_daily_same_day_when_hour_ahead():
    after = datetime(2026, 6, 1, 3, 0, tzinfo=dt_tz.utc)  # 08:00 Asia/Karachi (UTC+5)
    nxt = compute_next_run(frequency="daily", hour=9, weekday=None, day=None, tz="Asia/Karachi", after=after)
    assert nxt == datetime(2026, 6, 1, 4, 0, tzinfo=dt_tz.utc)  # 09:00 PKT == 04:00 UTC


def test_daily_rolls_to_tomorrow_when_hour_passed():
    after = datetime(2026, 6, 1, 6, 0, tzinfo=dt_tz.utc)  # 11:00 PKT
    nxt = compute_next_run(frequency="daily", hour=9, weekday=None, day=None, tz="Asia/Karachi", after=after)
    assert nxt == datetime(2026, 6, 2, 4, 0, tzinfo=dt_tz.utc)


def test_weekly_next_weekday():
    after = datetime(2026, 6, 1, 12, 0, tzinfo=dt_tz.utc)  # Mon
    nxt = compute_next_run(frequency="weekly", hour=9, weekday=4, day=None, tz="UTC", after=after)  # Fri
    assert nxt == datetime(2026, 6, 5, 9, 0, tzinfo=dt_tz.utc)


def test_weekly_wraps_to_next_week_when_same_day_passed():
    after = datetime(2026, 6, 5, 10, 0, tzinfo=dt_tz.utc)  # Fri 10:00, target Fri 09:00
    nxt = compute_next_run(frequency="weekly", hour=9, weekday=4, day=None, tz="UTC", after=after)
    assert nxt == datetime(2026, 6, 12, 9, 0, tzinfo=dt_tz.utc)


def test_monthly_next_day():
    after = datetime(2026, 6, 20, 12, 0, tzinfo=dt_tz.utc)
    nxt = compute_next_run(frequency="monthly", hour=0, weekday=None, day=15, tz="UTC", after=after)
    assert nxt == datetime(2026, 7, 15, 0, 0, tzinfo=dt_tz.utc)


def test_monthly_same_month_when_day_ahead():
    after = datetime(2026, 6, 10, 12, 0, tzinfo=dt_tz.utc)
    nxt = compute_next_run(frequency="monthly", hour=0, weekday=None, day=15, tz="UTC", after=after)
    assert nxt == datetime(2026, 6, 15, 0, 0, tzinfo=dt_tz.utc)


def test_dst_boundary_us_eastern():
    # US spring-forward 2026-03-08; a 09:00 America/New_York daily run lands correctly after it
    after = datetime(2026, 3, 7, 20, 0, tzinfo=dt_tz.utc)  # Sat 15:00 EST
    nxt = compute_next_run(frequency="daily", hour=9, weekday=None, day=None, tz="America/New_York", after=after)
    assert nxt == datetime(2026, 3, 8, 13, 0, tzinfo=dt_tz.utc)  # 09:00 EDT == 13:00 UTC


def test_bad_timezone_falls_back_to_utc():
    after = datetime(2026, 6, 1, 3, 0, tzinfo=dt_tz.utc)
    nxt = compute_next_run(frequency="daily", hour=9, weekday=None, day=None, tz="Not/AZone", after=after)
    assert nxt == datetime(2026, 6, 1, 9, 0, tzinfo=dt_tz.utc)
