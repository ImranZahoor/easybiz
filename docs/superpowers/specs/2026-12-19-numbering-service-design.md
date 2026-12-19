# Numbering Service — Design

**Status:** Design, pending approval. Dependency #1 of the Payroll program (`2026-12-19-payroll-program-overview.md`).

**Date:** 2026-12-19

## Intent & why

A shared, long-lived core service that hands out **human-readable, per-tenant, per-document-type identifiers** — payslip numbers, pay-run numbers, bank-file numbers, and later invoices, settlements, contractor bills, and anything else that needs a stable business reference distinct from its UUID primary key. Built first because it is foundational infrastructure many modules will depend on for years, and because legal documents (payslips, bank files) need a guarantee that primary-key UUIDs cannot give: a formatted, sequential, optionally **gapless** number.

Primary keys stay UUID everywhere (cross-module refs by UUID only). A number from this service is an *additional* business attribute on a record, not its identity.

## Goals

- One call site: `next_number(doc_type)` returns a formatted string (e.g. `PAY-2026-000123`).
- **Configurable format per document type** — tokens for sequence value (with padding), year, month, and tenant code — editable per tenant.
- **Period reset** — none / yearly / monthly (the sequence restarts at 1 when the period rolls over).
- **Two guarantee modes:**
  - *Fast (default, gaps allowed):* issuance never blocks the caller's business transaction; a rolled-back caller leaves a gap. For high-volume or draft references where gaps don't matter.
  - *Gapless (opt-in, legal documents):* no gaps and no duplicates; the number is reclaimed if the caller's transaction rolls back. For payslips, bank files, invoices.
- **Idempotent allocation (optional):** `next_number(doc_type, key=...)` returns the same number for the same key, so a retried finalize does not burn or duplicate a number.
- Correct under concurrency; strictly tenant-isolated; no cross-tenant or global numbering.

## Non-goals / anti-goals

- Not a replacement for UUID primary keys, not a foreign-key mechanism.
- No cross-tenant/global sequences, no multi-region/distributed coordination.
- No rich admin UI in this slice — a minimal config surface only; the polished settings screen ships with the first consuming module's settings page.
- **Anti-goals:** never hand the same number to two documents; never reuse a gapless number; numbers never leak across tenants.

## Constraints

- Django + django-tenants; sequences are per-tenant → `easybiz.core.numbering` is a **TENANT_APPS** core app (mirrors `notifications`). Tables in the tenant schema, `numbering_*` prefix.
- Called by modules via direct import `from easybiz.core.numbering import service`; errors raised as `DomainError`.
- PostgreSQL only (real DB in tests; no sqlite/mocks).
- House style: terse docstrings, minimal comments.

## Approaches considered

1. **PostgreSQL native `SEQUENCE` per (tenant, doc_type).** Fast and lock-free, but gaps on rollback are unavoidable (no gapless mode), dynamic per-type sequence creation/reset is awkward, and formatting/period-reset must be bolted on separately. Rejected as the sole mechanism — can't satisfy the gapless requirement.
2. **Counter row per sequence with `SELECT … FOR UPDATE`.** One model carries value + format + reset policy + mode. Supports both guarantee modes, formatting, and period reset uniformly; gapless is natural (allocate in the caller's transaction); fast mode is achieved by allocating in an autonomous transaction. Lock contention exists only within a single doc_type and only in gapless mode, which is legal-document (low) volume. **Chosen.**
3. **Hi/lo or block pre-allocation.** Each worker reserves a block of N. Fast, but reintroduces gaps and wasted ranges, and complicates reset/format. Overkill for expected volumes. Rejected.

## Chosen design

**Model `NumberSequence`** (tenant schema, `db_table="numbering_sequence"`):
`doc_type` (unique, e.g. `"payslip"`), `format` (template string), `padding` (int, zero-pad width for the sequence token), `current_value` (BigInteger), `reset_period` (`none`|`yearly`|`monthly`), `period_key` (the period the counter currently belongs to, e.g. `"2026"` or `"2026-12"`, empty when `reset_period=none`), `gapless` (bool), `updated_at`.

**Model `NumberAllocation`** (tenant schema, `db_table="numbering_allocation"`) for idempotency: `doc_type`, `key`, `number`, `created_at`, unique on `(doc_type, key)`.

**Pure formatter** `render_number(fmt, value, *, padding, at, tenant_code) -> str` — substitutes tokens `{SEQ}` (zero-padded to `padding`), `{YYYY}`, `{YY}`, `{MM}`, `{TENANT}`. No I/O; unit-tested across token combinations.

**Two mechanisms, one call site.** `gapless` on the config row selects the mechanism:

- **Gapless (`gapless=True`, legal docs):** backed by the `NumberSequence.current_value` counter.
  `next_number(doc_type, *, at=None, key=None)`:
  1. Lock the `NumberSequence` row (`select_for_update`).
  2. If `key` given, re-check `NumberAllocation` for `(doc_type, key)` **under that lock**; if present, return its number (idempotent replay).
  3. If `reset_period` is set and the period derived from `at` is **strictly after** `period_key`, reset `current_value=0` and advance `period_key` (never reset for an older/backdated `at`).
  4. Increment `current_value`, render, save; if `key` given, insert the `NumberAllocation` (`ON CONFLICT DO NOTHING`, then re-select the winner).
  Runs **inside the caller's atomic block** — a rollback reclaims the number; concurrent finalizers serialize on the row. No gaps.

- **Fast (`gapless=False`, default — gaps OK):** backed by a **native PostgreSQL sequence per (doc_type[, period])** living in the tenant schema (so django-tenants' `search_path` gives isolation with no second connection), created lazily with `CREATE SEQUENCE IF NOT EXISTS`. `next_number` calls `nextval()` — inherently autonomous (never rolled back → gaps on caller rollback, the accepted cost; never blocks; never duplicates). **Period reset is implicit via the sequence name** (`…_<period>`): a new period is simply a new sequence starting at 1 — no `ALTER … RESTART` race. The `NumberSequence` row still holds format/padding/reset/gapless config; only the counter lives in the native sequence. Keyed idempotency in fast mode is **best-effort** (`NumberAllocation` with `ON CONFLICT`; a concurrent first-use may burn one number = a gap) — guaranteed-no-dup idempotency is a gapless-only property, and the keyed consumers that need retry-safety (pay runs) are gapless.

- `configure(doc_type, *, format=None, padding=None, reset_period=None, gapless=None)` — upsert config. Validates: the format contains `{SEQ}` and only whitelisted tokens (`{SEQ}{YYYY}{YY}{MM}{TENANT}`); a `gapless=True` type is not silently downgraded to fast after it has issued numbers. Config changes never alter already-issued numbers.
- `register_defaults(specs)` — modules declare their doc types + default config; seeded via the kernel's module-enable `seed_defaults` hook, **create-missing-only** (never overwrites a tenant's customized config on re-enable/upgrade). Core seeds nothing itself; Payroll seeds `payslip`, `pay_run`, `bank_file` (gapless, yearly reset) when it lands. A read/update config API ships with the first consumer's settings screen (deferred here).

**Tenant code & timezone source:** always looked up via `Tenant.objects.filter(schema_name=connection.schema_name).first()` — **never** `connection.tenant`, which is a `FakeTenant` (no `.slug`/`.timezone`) under the `schema_context` worker path. `at` is interpreted in that tenant's `timezone` so period boundaries match the tenant's day. Fallback when no row / blank slug: `{TENANT}` renders empty, timezone defaults to UTC (mirrors `notifications`).

**Caller contract for gapless (documented, enforced by convention):** allocate the gapless number in the **same atomic block that commits the document**, and do not swallow errors between allocation and commit — `in_atomic_block` is a guard, not a guarantee that the number and the document share commit fate.

## Decided since first draft (builder-check resolutions)

- **Fast mode = native Postgres sequence per `(doc_type[, period])`**, not an autonomous second connection (which is a search-path/tenant-isolation hazard under django-tenants and breaks the rolled-back-transaction test harness). Period reset is implicit via per-period sequence names.
- **Period reset only advances forward** (strictly-after `period_key`); a backdated `at` never resets the live counter.
- **Idempotency:** guaranteed-no-dup for gapless (key checked under the row lock + `ON CONFLICT` re-select); best-effort for fast. `NumberAllocation` rows are permanent (an audit trail; no TTL) — fine for the payslip/pay-run volumes in scope.
- **Format validation:** must contain `{SEQ}`; only whitelisted tokens allowed.
- **`register_defaults` is create-missing-only.** `NumberSequence` carries `created_at`/`updated_at`.
- **Tenant slug/timezone** come from the `Tenant` row by `schema_name`, never `connection.tenant`.

## What's left to the builder

- Exact token-render implementation and format-validation code.
- The lazy `CREATE SEQUENCE IF NOT EXISTS` naming + `nextval` wrapper for fast mode (raw SQL in the tenant schema), and the per-period sequence-name scheme.
- Migration(s) for `NumberSequence`/`NumberAllocation` and the `register_defaults` seeding-hook shape.
- Config API deferred to the first consumer (service + `configure()` are enough for the dependency build).

## Review focus (for the plan's tests)

- Concurrency: two allocators on the same doc_type never return the same number (gapless and fast both).
- Gapless rollback reclaims the number (no gap); fast rollback leaves a gap but never a duplicate.
- Idempotent `key` returns the identical number on replay, even across a rollback-then-retry.
- Period reset fires exactly on the period boundary in the tenant's timezone, not UTC.
- Tenant isolation: the same doc_type in two tenants keeps independent counters.
