# Recurring Scheduled Notifications + Per-Tenant Timezone (F9 Slice 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins define recurring schedules that emit a notification kind to recipients on a repeat; schedule times are computed in the tenant's timezone.

**Architecture:** A per-tenant `notif_schedule` model holds the recurrence. A pure `compute_next_run` function derives the next UTC instant from `(frequency, hour, weekday, day, tz)` via `zoneinfo`. The worker (`run_notifications`) picks due schedules, resolves recipients (role→UserRole∩active membership; all→active members), calls `notify()`, and advances `next_run_at` in the same transaction (idempotent). `Tenant.timezone` (shared schema) is read for the zone; POST computes the initial `next_run_at`.

**Tech Stack:** Django 6.1, django-ninja, django-tenants, PostgreSQL, `zoneinfo`; React 18 + TS + orval.

**Spec:** `docs/superpowers/specs/2026-12-18-notifications-enhancements-design.md` (Feature 5 + F5 timezone addendum).

## Global Constraints

- `iam` + `notifications` are TENANT_APPS (per-tenant schema); `users` + `tenancy` are SHARED_APPS (public). `UserRole`/`Role`/`notif_*` live in the tenant schema; `User`/`Membership`/`Tenant` in public.
- `USE_TZ=True`; all stored datetimes are tz-aware UTC. `next_run_at` is stored UTC.
- `frequency ∈ {daily, weekly, monthly}`; `hour ∈ 0..23`; `weekday ∈ 0..6` (Mon=0, used for weekly); `day ∈ 1..28` (monthly; capped at 28 so every month is valid).
- Recipient resolution runs inside the tenant schema; `role` recipients are intersected with active membership of that tenant; `all` = active members. Tenant isolation must hold (a schedule only ever reaches its own tenant's users).
- House style: no module docstrings, terse one-line docstrings, minimal inline comments.
- Backend tests on real PostgreSQL (no sqlite/mocks).

## Review Focus

- **DST / timezone correctness:** `compute_next_run` for a tenant in a DST zone must land on the right UTC instant across a spring-forward/fall-back boundary (compute in local tz, then convert to UTC — never add fixed UTC offsets). Pinned in Task 2.
- **Worker idempotency / no double-fire:** a schedule picked and fired must have `next_run_at` advanced in the same transaction, so a second worker pass (or a crash-retry) never re-sends the same occurrence. Pinned in Task 3.
- **Tenant isolation of recipients:** `all`/`role` resolution must never include users outside the current tenant's active membership. Pinned in Task 3.
- **Inactive / unknown role:** a schedule whose `role` matches no users (role deleted, no holders) fires nothing but still advances `next_run_at` (doesn't wedge). Pinned in Task 3.
- **Invalid timezone string on the Tenant:** a bad/empty `Tenant.timezone` falls back to UTC rather than raising in the worker. Pinned in Task 2.
- **POST initial next_run_at:** creating a schedule computes `next_run_at` immediately (not left null until the first worker pass). Pinned in Task 4.

---

## Task 1: `Tenant.timezone` + timezone API

**Files:**
- Modify: `easybiz/core/tenancy/models.py`
- Create: `easybiz/core/tenancy/migrations/0003_tenant_timezone.py`
- Modify: `easybiz/core/notifications/commands.py` (`get_tenant_timezone`, `set_tenant_timezone`), `easybiz/core/notifications/api.py`, `easybiz/core/notifications/schemas.py`
- Test: `tests/test_tenant_timezone.py` (new)

**Interfaces:**
- Produces: `Tenant.timezone = CharField(max_length=64, default="UTC")`.
- Produces: `commands.get_tenant_timezone() -> str` and `commands.set_tenant_timezone(tz: str) -> None` — operate on the **current** tenant (resolve via `connection.tenant`); `set` validates `tz` is a known `zoneinfo` key (raises `DomainError(400)` otherwise).
- Produces: `GET /api/core/notifications/timezone` → `{timezone}`; `PUT /api/core/notifications/timezone` (`core.notification.manage`) body `{timezone}` → `{timezone}`.

- [ ] **Step 1: Write failing tests** — `set_tenant_timezone("Asia/Karachi")` then `get_tenant_timezone() == "Asia/Karachi"`; `set_tenant_timezone("Not/AZone")` raises; `PUT /timezone` with a valid zone returns 200 + echoes; invalid zone → 400; `GET /timezone` default is `"UTC"`.
- [ ] **Step 2: Run → FAIL.** Run: `uv run pytest tests/test_tenant_timezone.py -q`
- [ ] **Step 3: Implement.** Add the field + migration (`makemigrations tenancy`). `commands`: resolve the current tenant via `from django.db import connection; connection.tenant`; validate with `zoneinfo.available_timezones()` membership or `ZoneInfo(tz)` in a try. Add `TimezoneIn`/`TimezoneOut` schemas; two endpoints.
- [ ] **Step 4: Run → PASS.** Run: `uv run pytest tests/test_tenant_timezone.py -q`
- [ ] **Step 5: Commit** `feat: per-tenant timezone + timezone API`

---

## Task 2: `Schedule` model + `compute_next_run`

**Files:**
- Modify: `easybiz/core/notifications/models.py`
- Create: `easybiz/core/notifications/migrations/0009_schedule.py`
- Create: `easybiz/core/notifications/scheduling.py` (`compute_next_run`)
- Test: `tests/test_schedule_timing.py` (new)

**Interfaces:**
- Produces: `Schedule` (`db_table="notif_schedule"`): `id` (UUID pk), `kind` (CharField), `recipients` (JSONField, `{"type": "role"|"all", "role"?: str}`), `context` (JSONField, default dict), `frequency` (CharField), `hour` (PositiveSmallIntegerField), `weekday` (PositiveSmallIntegerField, null), `day` (PositiveSmallIntegerField, null), `is_active` (bool default True), `next_run_at` (DateTimeField, null), `last_run_at` (DateTimeField, null), `created_at` (auto_now_add).
- Produces: `compute_next_run(*, frequency: str, hour: int, weekday: int | None, day: int | None, tz: str, after: datetime) -> datetime` — the next occurrence strictly after `after`, returned as a tz-aware UTC datetime. Computes in the tenant's local zone then converts to UTC. A `tz` that `ZoneInfo` can't load falls back to UTC.

- [ ] **Step 1: Write failing tests** (all `after` and results tz-aware):
```python
from datetime import datetime, timezone as dt_tz
from zoneinfo import ZoneInfo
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

def test_monthly_next_day():
    after = datetime(2026, 6, 20, 12, 0, tzinfo=dt_tz.utc)
    nxt = compute_next_run(frequency="monthly", hour=0, weekday=None, day=15, tz="UTC", after=after)
    assert nxt == datetime(2026, 7, 15, 0, 0, tzinfo=dt_tz.utc)

def test_dst_boundary_us_eastern():
    # US spring-forward 2026-03-08; a 09:00 America/New_York daily run lands correctly either side
    after = datetime(2026, 3, 7, 20, 0, tzinfo=dt_tz.utc)   # Sat 15:00 EST
    nxt = compute_next_run(frequency="daily", hour=9, weekday=None, day=None, tz="America/New_York", after=after)
    assert nxt == datetime(2026, 3, 8, 13, 0, tzinfo=dt_tz.utc)  # 09:00 EDT == 13:00 UTC

def test_bad_timezone_falls_back_to_utc():
    after = datetime(2026, 6, 1, 3, 0, tzinfo=dt_tz.utc)
    nxt = compute_next_run(frequency="daily", hour=9, weekday=None, day=None, tz="Not/AZone", after=after)
    assert nxt == datetime(2026, 6, 1, 9, 0, tzinfo=dt_tz.utc)
```
- [ ] **Step 2: Run → FAIL.** Run: `uv run pytest tests/test_schedule_timing.py -q`
- [ ] **Step 3: Implement** `compute_next_run` (local-tz arithmetic → `.astimezone(utc)`), `Schedule` model, `makemigrations notifications` (expect `0009_schedule`).
- [ ] **Step 4: Run → PASS.** Run: `uv run pytest tests/test_schedule_timing.py -q`
- [ ] **Step 5: Commit** `feat: notif_schedule model + compute_next_run`

---

## Task 3: Worker — fire due schedules

**Files:**
- Modify: `easybiz/core/notifications/service.py` (`process_due_schedules`)
- Modify: `easybiz/core/notifications/management/commands/run_notifications.py`
- Test: `tests/test_schedule_worker.py` (new)

**Interfaces:**
- Consumes: `Schedule`, `compute_next_run` (Task 2); `commands.get_tenant_timezone` (Task 1); `notify` (existing).
- Produces: `process_due_schedules(now: datetime | None = None) -> Counter` — for each `is_active` schedule with `next_run_at <= now`, in its own transaction: `select_for_update(skip_locked=True)`, resolve recipients, `notify(user_ids, kind, context)`, set `last_run_at = now`, `next_run_at = compute_next_run(..., after=now)`, save. Recipient resolution: `all` → active members of the current tenant; `role` → `UserRole.objects.filter(role__name=role)` user_ids ∩ active members. `run_notifications` calls it alongside `process_due_deliveries` inside the per-tenant `schema_context`.

- [ ] **Step 1: Write failing tests**
  - a due `all` schedule fires `notify` to every active member and advances `next_run_at` strictly `> now`, sets `last_run_at`.
  - a due `role` schedule reaches only holders of that role who are active members; a non-member role-holder is excluded.
  - running the worker twice in a row fires the schedule exactly once (idempotent: second pass sees advanced `next_run_at`).
  - a `role` matching no users fires nothing but still advances `next_run_at` (not wedged) and `is_active` stays true.
  - an inactive schedule is never picked.
  (Build tenants/users/roles with existing helpers; resolve the schedule inside `tenant_context`.)
- [ ] **Step 2: Run → FAIL.** Run: `uv run pytest tests/test_schedule_worker.py -q`
- [ ] **Step 3: Implement** `process_due_schedules` + wire into `run_notifications` (call it in the same `schema_context` block as `process_due_deliveries`, each guarded by the existing per-tenant try/except).
- [ ] **Step 4: Run → PASS**, plus regression `uv run pytest tests/test_run_notifications.py tests/test_notify_deliveries.py -q`
- [ ] **Step 5: Commit** `feat: worker fires due recurring schedules (idempotent, tenant-scoped)`

---

## Task 4: Schedules CRUD API

**Files:**
- Modify: `easybiz/core/notifications/commands.py` (`set_schedule`, `delete_schedule`), `easybiz/core/notifications/queries.py` (`list_schedules`), `easybiz/core/notifications/schemas.py`, `easybiz/core/notifications/api.py`
- Test: `tests/test_schedule_api.py` (new)

**Interfaces:**
- Consumes: `Schedule`, `compute_next_run` (Task 2), `get_tenant_timezone` (Task 1).
- Produces: `commands.set_schedule(schedule_id, *, kind, recipients, context, frequency, hour, weekday, day, is_active) -> Schedule` — validates `kind` (via `get_kind`), `frequency`, ranges; computes `next_run_at = compute_next_run(..., after=timezone.now())` using the tenant tz when active (else leaves it but still computes). `queries.list_schedules() -> list[dict]`.
- Produces: `GET /schedules`, `POST /schedules` (201), `PUT /schedules/{id}`, `DELETE /schedules/{id}` — all `core.notification.manage`. `ScheduleIn`/`ScheduleOut` schemas (`ScheduleOut` includes `next_run_at`, `last_run_at` as isoformat strings or null).

- [ ] **Step 1: Write failing tests** — POST a daily schedule → 201 and `next_run_at` is non-null and in the future; GET lists it; PUT changes `hour` and recomputes `next_run_at`; DELETE removes it; POST with an unknown kind → 400; endpoints require `core.notification.manage` (limited token → 403). Mirror `tests/test_notif_templates_api.py` helpers.
- [ ] **Step 2: Run → FAIL.** Run: `uv run pytest tests/test_schedule_api.py -q`
- [ ] **Step 3: Implement** commands/queries/schemas/endpoints.
- [ ] **Step 4: Run → PASS.** Run: `uv run pytest tests/test_schedule_api.py -q`
- [ ] **Step 5: Commit** `feat: recurring schedules CRUD API`

---

## Task 5: Frontend — Schedules card + timezone control

**Files:**
- Modify: `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.tsx`
- Modify: `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.test.tsx`
- Regenerate: `@easybiz/api-client` (schedule + timezone hooks/types)
- Test (FE): `NotificationsAdmin.test.tsx`

**Interfaces:**
- Consumes: the regenerated schedule + timezone hooks/types (Task 1, Task 4).
- Produces: a "Timezone" control (text input or select) that PUTs the tenant timezone; a "Schedules" card listing schedules with an add form (kind, frequency, hour, recipients type/role, weekday/day as relevant) and a remove action; the kind + frequency options come from the kinds catalog / static lists.

- [ ] **Step 1: Write failing test** — mock the schedules list + timezone hooks; assert the Schedules card renders a listed schedule and that adding one calls the create mutation with the entered fields; assert the timezone control saves via the timezone mutation. (One focused test per behavior, mirroring the existing webhook-card tests.)
- [ ] **Step 2: Run → FAIL.** Run (from `frontend/`): `bun run --filter @easybiz/shell test -- --run NotificationsAdmin`
- [ ] **Step 3: Implement** — regen the client (`refresh-schema` + `generate`); add the timezone control + Schedules card wired to the new hooks.
- [ ] **Step 4: Run → PASS**, plus `bun run --filter @easybiz/shell typecheck` green. (Note: the regen is pure-additive here; no cross-cutting schema churn expected.)
- [ ] **Step 5: Commit** `feat: Schedules card + timezone control in Notifications admin`

---

## Self-review

- **Spec coverage (F5):** `notif_schedule` model ✓ (T2); worker picks due, resolves recipients, advances `next_run_at` idempotently ✓ (T3); API GET/POST/PUT/DELETE ✓ (T4); admin Schedules card ✓ (T5); per-tenant `Tenant.timezone` + `zoneinfo` + POST computes initial `next_run_at` ✓ (T1/T2/T4); timezone control ✓ (T5).
- **Type consistency:** `compute_next_run(*, frequency, hour, weekday, day, tz, after) -> datetime` (T2) consumed identically by worker (T3) and `set_schedule` (T4); `get_tenant_timezone()`/`set_tenant_timezone()` (T1) consumed by worker (T3) and API (T4); `Schedule` fields (T2) are the source for schemas (T4).
- **Review Focus → tests:** DST boundary + bad-tz fallback (T2), idempotency + tenant isolation + empty-role (T3), POST initial next_run_at (T4). Pinned.
- **Security:** recipient resolution runs inside the tenant schema and intersects with that tenant's active membership — no cross-tenant reach. Worth a focused check in the final whole-branch review; no secrets introduced. → final review on the most-capable model.
- **Proportion:** 5 tasks, each an independently testable layer; `compute_next_run` is the one non-trivial algorithm and carries the heaviest tests.
