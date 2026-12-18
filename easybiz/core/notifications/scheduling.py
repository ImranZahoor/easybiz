from __future__ import annotations

from datetime import date, datetime, timedelta, timezone as dt_tz
from zoneinfo import ZoneInfo


def _zone(tz: str) -> ZoneInfo:
    try:
        return ZoneInfo(tz)
    except Exception:  # noqa: BLE001
        return ZoneInfo("UTC")


def _at(d: date, hour: int, zone: ZoneInfo) -> datetime:
    return datetime(d.year, d.month, d.day, hour, tzinfo=zone)


def compute_next_run(
    *, frequency: str, hour: int, weekday: int | None, day: int | None, tz: str, after: datetime
) -> datetime:
    """The next occurrence strictly after `after`, as a UTC datetime. Computed in the tenant's
    local zone (so DST is handled), then converted to UTC. An unloadable tz falls back to UTC."""
    zone = _zone(tz)
    local = after.astimezone(zone)
    if frequency == "daily":
        cand = _at(local.date(), hour, zone)
        if cand <= local:
            cand = _at(local.date() + timedelta(days=1), hour, zone)
    elif frequency == "weekly":
        days_ahead = ((weekday or 0) - local.weekday()) % 7
        cand = _at(local.date() + timedelta(days=days_ahead), hour, zone)
        if cand <= local:
            cand = _at(local.date() + timedelta(days=days_ahead + 7), hour, zone)
    elif frequency == "monthly":
        target = day or 1
        cand = _at(local.date().replace(day=target), hour, zone)
        if cand <= local:
            year = local.year + (1 if local.month == 12 else 0)
            month = 1 if local.month == 12 else local.month + 1
            cand = _at(date(year, month, target), hour, zone)
    else:
        raise ValueError(f"unknown frequency {frequency!r}")
    return cand.astimezone(dt_tz.utc)
