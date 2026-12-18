# Numbering Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-tenant core service that issues configurable, formatted business numbers with a fast (gaps-OK) default and an opt-in strictly-gapless mode plus optional keyed idempotency.

**Architecture:** A core TENANT app `easybiz.core.numbering`. A `NumberSequence` config/counter row + a `NumberAllocation` idempotency row per tenant. Gapless mode increments the counter under `SELECT … FOR UPDATE` in the caller's transaction; fast mode wraps a native Postgres sequence per `(doc_type[, period])`. A pure formatter renders the number. Consumers call `from easybiz.core.numbering import service`.

**Tech Stack:** Django 6.1, django-tenants, PostgreSQL (native sequences + row locks), pytest on real PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-12-19-numbering-service-design.md` (includes the builder-check resolutions). Program context: `docs/superpowers/specs/2026-12-19-payroll-program-overview.md`.

## Global Constraints

- Core TENANT app (per-tenant tables), tables prefixed `numbering_`; add `easybiz.core.numbering` to `TENANT_APPS` in `config/settings.py`.
- Consumed by direct import `from easybiz.core.numbering import service`; errors are `DomainError`.
- Money/Decimal rules N/A here, but the same discipline applies: no float, deterministic output.
- PostgreSQL only; tests on the real DB (no sqlite/mocks). Tests that must observe commit/rollback or native-sequence behaviour use a transactional test (pytest `transactional_db` / `TransactionTestCase` semantics), not the default wrapped-transaction fixture.
- Tenant slug + timezone come from `Tenant.objects.filter(schema_name=connection.schema_name).first()`, never `connection.tenant` (FakeTenant under the worker's `schema_context`).
- House style: no module docstrings, terse one-line docstrings, minimal inline comments.

## Review Focus

- **Duplicate numbers** — two allocations on one `doc_type` must never return the same string (gapless: row lock; fast: `nextval`). Pinned in Tasks 2 & 3.
- **Gapless rollback** — a number allocated then rolled back is reclaimed (no gap, no dup). Pinned in Task 2.
- **Fast rollback** — a fast number is NOT reclaimed (gap is acceptable) but never duplicated. Pinned in Task 3.
- **Backdated period reset** — an older `at` must never rewind a live counter; reset only on a strictly-later period. Pinned in Task 2.
- **Keyed idempotency across retry** — same `(doc_type, key)` returns the identical number even after a rollback-then-retry (gapless: guaranteed). Pinned in Task 2.
- **Tenant isolation** — the same `doc_type` in two tenants keeps independent counters/sequences. Pinned in Tasks 2 & 3.
- **Format validation** — a format without `{SEQ}`, or with an unknown token, is rejected before it can mint colliding numbers. Pinned in Task 1.

---

## Task 1: App scaffold + models + pure formatter

**Files:**
- Create: `easybiz/core/numbering/__init__.py`, `apps.py`, `models.py`, `formatting.py`
- Modify: `config/settings.py` (add to `TENANT_APPS`)
- Create: `easybiz/core/numbering/migrations/0001_initial.py`
- Test: `tests/test_numbering_format.py`

**Interfaces:**
- Produces: app label `numbering`; `NumberSequence` (`db_table="numbering_sequence"`): `doc_type` (unique CharField), `format` (CharField), `padding` (PositiveSmallIntegerField, default 0), `current_value` (BigIntegerField, default 0), `reset_period` (CharField: `none|yearly|monthly`, default `none`), `period_key` (CharField, blank), `gapless` (BooleanField, default False), `created_at`/`updated_at`. `NumberAllocation` (`db_table="numbering_allocation"`): `doc_type`, `key`, `number`, `created_at`; `unique_together=("doc_type","key")`.
- Produces: `formatting.render_number(fmt: str, value: int, *, padding: int, at: datetime, tenant_code: str) -> str` (tokens `{SEQ}`,`{YYYY}`,`{YY}`,`{MM}`,`{TENANT}`; `{SEQ}` zero-padded to `padding`); `formatting.validate_format(fmt: str) -> None` (raises `DomainError(400)` if `{SEQ}` absent or any `{...}` token is outside the whitelist).

- [ ] **Step 1: Write failing tests** in `tests/test_numbering_format.py`:
```python
from datetime import datetime, timezone as dt_tz
import pytest
from easybiz.core.errors import DomainError
from easybiz.core.numbering.formatting import render_number, validate_format

AT = datetime(2026, 3, 9, 12, 0, tzinfo=dt_tz.utc)

def test_renders_all_tokens():
    out = render_number("PAY-{YYYY}{MM}-{SEQ}-{TENANT}", 42, padding=6, at=AT, tenant_code="acme")
    assert out == "PAY-202603-000042-acme"

def test_seq_padding_zero_means_no_pad():
    assert render_number("{SEQ}", 7, padding=0, at=AT, tenant_code="x") == "7"

def test_yy_token():
    assert render_number("{YY}-{SEQ}", 1, padding=3, at=AT, tenant_code="x") == "26-001"

def test_validate_requires_seq():
    with pytest.raises(DomainError):
        validate_format("INV-{YYYY}")

def test_validate_rejects_unknown_token():
    with pytest.raises(DomainError):
        validate_format("{SEQ}-{BOGUS}")

def test_validate_accepts_whitelisted():
    validate_format("{TENANT}-{YYYY}{MM}-{SEQ}")  # no raise
```
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_numbering_format.py -q`
- [ ] **Step 3: Implement** the app scaffold (`apps.py` label `numbering`, no `ready()` hook needed), add `"easybiz.core.numbering"` to `TENANT_APPS`, the two models, `makemigrations numbering`, and `formatting.py`.
- [ ] **Step 4: Run → PASS.** `uv run pytest tests/test_numbering_format.py -q`
- [ ] **Step 5: Commit** `feat: numbering app scaffold + models + formatter`

---

## Task 2: Config, tenant resolution, gapless allocation + idempotency

**Files:**
- Create: `easybiz/core/numbering/service.py`
- Test: `tests/test_numbering_gapless.py`

**Interfaces:**
- Consumes: models + `formatting` (Task 1).
- Produces:
  - `configure(doc_type, *, format=None, padding=None, reset_period=None, gapless=None) -> NumberSequence` — upsert; validates format via `validate_format`; raises `DomainError` if downgrading an already-used `gapless=True` type to fast.
  - `register_defaults(specs: list[dict]) -> None` — create-missing-only (each spec: `doc_type`, `format`, `padding`, `reset_period`, `gapless`); never overwrites existing config.
  - `next_number(doc_type, *, at=None, key=None) -> str` — for a `gapless=True` sequence: assert `in_atomic_block`; `select_for_update` the row; if `key` and a `NumberAllocation` exists, return it; forward-only period reset; increment, render, save; record allocation with `ON CONFLICT DO NOTHING` then re-select. (Fast path added in Task 3; until then `next_number` handles gapless and raises `DomainError` for fast types.)
  - internal `_tenant_ctx() -> tuple[str, str]` → `(tenant_code, timezone)` via `Tenant` lookup by `connection.schema_name`, fallback `("", "UTC")`.

- [ ] **Step 1: Write failing tests** in `tests/test_numbering_gapless.py` (use the `synced`/`provision`/`tenant_context` fixtures; gapless calls wrapped in `transaction.atomic()`):
  - `configure` + `next_number` renders a formatted gapless number; a second call increments.
  - `register_defaults` creates a missing sequence and does NOT overwrite an existing one's customised `format`.
  - `configure` rejects a format missing `{SEQ}`; rejects downgrading a used gapless type.
  - **Rollback reclaims:** allocate inside an atomic block, roll back (savepoint), allocate again → same number (no gap).
  - **Forward-only reset:** with `reset_period="yearly"`, an `at` in a later year resets to 1; a subsequent call with an *earlier* `at` does NOT reset (keeps climbing).
  - **Keyed idempotency:** `next_number(dt, key="k")` twice returns the identical number; and after a rollback-then-retry with the same key, still identical.
  - **Tenant isolation:** the same `doc_type` configured in two tenants keeps independent `current_value`.
  - **in_atomic_block guard:** calling a gapless `next_number` outside any atomic block raises `DomainError`.
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_numbering_gapless.py -q`
- [ ] **Step 3: Implement** `service.py` (gapless path + config + tenant ctx). Note: the `key` re-check and the `NumberAllocation` insert both happen under the held row lock so the "returns identical number" property holds without a separate race window.
- [ ] **Step 4: Run → PASS.** `uv run pytest tests/test_numbering_gapless.py -q`
- [ ] **Step 5: Commit** `feat: numbering config + gapless allocation with keyed idempotency`

---

## Task 3: Fast allocation via native per-period sequences

**Files:**
- Modify: `easybiz/core/numbering/service.py` (fast branch of `next_number` + helpers)
- Test: `tests/test_numbering_fast.py`

**Interfaces:**
- Consumes: Task 2 service + models.
- Produces: the `gapless=False` branch of `next_number` — resolve the native sequence name `numbering_fast__<doc_type>[__<period>]` (period derived from `reset_period` + tenant-tz `at`), `CREATE SEQUENCE IF NOT EXISTS` it in the tenant schema (raw SQL; search_path handles isolation), `nextval` it, render via `formatting.render_number`. Keyed idempotency is best-effort: check/insert `NumberAllocation` with `ON CONFLICT`; on conflict return the existing number (the drawn `nextval` is discarded → a gap). No `in_atomic_block` requirement.

- [ ] **Step 1: Write failing tests** in `tests/test_numbering_fast.py` (transactional test — real commits so `nextval` + gap-on-rollback are observable):
  - fast `next_number` renders a formatted number; a second call increments by 1.
  - **Gap on rollback:** allocate in an atomic block, roll back, allocate again → the second number is **greater** (gap left, not reclaimed) and never equal to the first.
  - **Implicit period reset:** with `reset_period="yearly"`, two `at`s in different years draw from different sequences — the later-year first call starts at 1.
  - **Tenant isolation:** the same fast `doc_type` in two tenants draws independent sequences.
  - best-effort keyed idempotency: same `(doc_type, key)` returns the same stored number on replay.
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_numbering_fast.py -q`
- [ ] **Step 3: Implement** the fast branch (raw-SQL `CREATE SEQUENCE IF NOT EXISTS` + `nextval` via `django.db.connection.cursor()`; sequence name sanitised from `doc_type`/period).
- [ ] **Step 4: Run → PASS**, plus the whole numbering suite green: `uv run pytest tests/test_numbering_format.py tests/test_numbering_gapless.py tests/test_numbering_fast.py -q`
- [ ] **Step 5: Commit** `feat: numbering fast mode via native per-period sequences`

---

## Self-review

- **Spec coverage:** app + models + formatter ✓ (T1); configure/register_defaults/gapless/idempotency/tenant-ctx/reset ✓ (T2); fast native-sequence mode + implicit reset ✓ (T3). Config API intentionally deferred to the first consumer (per design).
- **Type consistency:** `render_number`/`validate_format` (T1) consumed by `service` (T2/T3); `next_number(doc_type, *, at, key)` signature identical across the gapless (T2) and fast (T3) branches; `_tenant_ctx` feeds `at`/`tenant_code` into the formatter in both.
- **Review Focus → tests:** no-dup (T2 lock / T3 nextval), gapless rollback-reclaim (T2), fast gap-on-rollback (T3), backdated no-reset (T2), keyed idempotency across retry (T2), tenant isolation (T2+T3), format validation (T1). Pinned.
- **Proportion:** 3 tasks, each a testable layer; the native-sequence raw SQL is the one non-ORM mechanism and carries the T3 tests. True multi-thread race testing is out of scope — the guarantees are enforced by `SELECT FOR UPDATE` (gapless) and `nextval` (fast) and verified via rollback/sequence-behaviour tests, which is the observable contract.
