# Payroll: overpayment clawback (negative arrears) — Design

## Intent / why

When a back-dated change lowers a prior **paid** period's entitlement — a retro salary
correction, a reversed allowance, a duplicate payment — the employee was **overpaid**. Arrears
(`arrears_for`) only ever tops up a *risen* entitlement (`delta > 0`); the negative case is
silently dropped today. Clawback is the mirror: detect the overpayment and recover it from a
later run, subject to approval and a per-period instalment, never driving net below the
minimum-net floor.

## Decisions (confirmed with the user)

- **Auto-detect, explicit approval to recover.** The engine detects the overpayment and records a
  `pending_approval` obligation; it only becomes a deduction line after an admin approves it
  (recovering wages needs consent/notice).
- **Instalment-capped recovery.** An approved clawback recovers at most a configured instalment
  per period (like a loan), floor permitting; the rest carries forward via its own balance.

## Approach

A clawback is structurally a **system-created loan sourced from a detected overpayment**, so it
reuses two proven mechanisms instead of inventing new ones:
- **Detection** mirrors the negative side of `arrears_for`: `overpaid = baseline − shadow` for a
  prior paid period (`baseline = settled_entitlement or entitlement_of`, `shadow =
  shadow_entitlement`).
- **Recovery** mirrors the loan slice: an `ClawbackObligation` (amount, instalment, balance,
  status) generates a **deferrable deduction line** that obeys the `min_net` floor, recovers
  `min(instalment, balance, floor/pct room)` per run, and its balance drops only at `mark_paid`.

Rejected alternatives: routing through the `DeductionCarryForward` ledger (no instalment /
approval / numbering semantics); an inline negative-arrears line (no approval gate, no
cross-period balance).

## Lifecycle

`detect` → `pending_approval` → `approve_clawback` (gated, sets instalment) → `active` →
recovered over runs → `closed`. `cancel_clawback` (forgive) from `pending_approval`/`active` →
`cancelled`. Detection is idempotent: it **skips a source that already has an OPEN
(pending/active) obligation**. Because detection WRITES at compute time (unlike read-only
`arrears_for`) and `compute_payslip`'s advisory lock is keyed on the *current* payslip (two draft
runs for different periods do not serialize against each other), the read-then-insert guard is
backed by a **DB-enforced partial unique index on `source_payslip_id` for open statuses**
(`UniqueConstraint(fields=["source_payslip_id"], condition=Q(status__in=[PENDING_APPROVAL,
ACTIVE]))`); detection catches the `IntegrityError` and skips. That makes concurrent detection
race-safe. `closed` and `cancelled` sources already have a corrected
baseline (see below), so they are not re-detected.

## settled_entitlement convergence

`settled_entitlement` is the arrears baseline. For a clawback it is lowered toward `shadow` so
the same overpayment is neither double-counted nor re-detected:
- **At recovery** (`recover_clawback`, mark_paid): lower the source payslip's
  `settled_entitlement` by the amount actually recovered. After full recovery,
  `settled = baseline − amount = baseline − (baseline − shadow) = shadow`.
- **At cancel** (forgive): set `settled_entitlement = shadow` directly (baseline corrected, no
  cash recovered).
Because detection skips sources with an open obligation, there is no re-detection window during
recovery; once `closed`/`cancelled`, `settled = shadow` so `delta = 0`.

## Floor / priority integration

`build_result` gains a `clawbacks` parameter (list of active obligations), joined into the
existing deferrable chain at a new `CLAWBACK_DEFER_PRIORITY = 9500`. Collect order is ascending
priority, so the chain is: structure deductions (~100, most protected) → loans (9000) →
clawbacks (9500) → carry-forward recovery (9999, defers first). I.e. a clawback is collected
after contractual loans but before already-deferred carry-forward, and defers before loans when
the floor bites. Clawback lines are `deferrable=True` and are **excluded from entitlement**
(`entitlement_of` + `shadow` already exclude loan/arrears/carryforward; add `clawback`), so
recovery timing never perturbs arrears.

## Data model

**`ClawbackObligation`** (new): `id`, `number` (gapless sequence `payroll_clawback`,
`CB-{YYYY}-{SEQ}`), `employee_id: UUID` (indexed), `source_payslip_id: UUID`,
`amount: Decimal(19,4)` (detected overpayment), `instalment: Decimal(19,4)` (0 until approved),
`balance: Decimal(19,4)`, `currency`, `status` (`ClawbackStatus`:
`PENDING_APPROVAL`/`ACTIVE`/`CLOSED`/`CANCELLED`), `note`, `approved_by: UUID|null`,
`detected_at`, `created_at`.

**Marker:** a seeded `clawback` `PayComponent` label (plain, like `loan`); `"clawback"` reserved
in `RESERVED_NAMES`.

## Commands / queries

- `detect_overpayments(employee_id, period_start, as_of)` — mirror of `arrears_for`'s loop over
  prior paid sources; for each `delta < 0` with no open obligation, create a `pending_approval`
  `ClawbackObligation(amount=balance=−delta)`. Called from `compute_payslip` (auto-detect),
  idempotent. Reads shadow; writes only new obligations.
- `approve_clawback(clawback_id, instalment, actor_id)` — `pending_approval` → `active`; validate
  `0 < instalment ≤ amount`; audit.
- `cancel_clawback(clawback_id, actor_id)` — open → `cancelled`; set source
  `settled_entitlement = shadow`; audit.
- `recover_clawback(slip)` — mark_paid reconcile: per `clawback` line `select_for_update()` the
  obligation, reduce balance by `min(line.amount, live balance)`, close at zero; then
  `select_for_update()` the SOURCE payslip and set `settled_entitlement = (source.settled_entitlement
  if not None else entitlement_of(source)) − recovered` (never a blind subtract — settled is often
  `None` at first recovery, exactly as `settle_arrears` handles it); trim the line + re-aggregate
  slip totals if the live balance was lower (overlapping-run safety, like `recover_loans`).
- `detect_overpayments` adds `"clawback"` to the `entitlement_of`/`shadow` exclusion tuples and to
  `defer_deductions`'s skip list (defensive — clawback lines are already `deferrable` so excluded,
  and never carry a `"deferred"` annotation). v1 cost: detection re-runs the shadow pass that
  `arrears_for` already does per source (bounded by the 366-day lookback) — accepted, not folded
  into `arrears_for` (which `mark_paid` also calls read-only).
- `queries.active_clawbacks(employee_id)` (recovery order) and `all_clawbacks(employee_id, status)`
  (read view).

## API (new permissions — security-review before PR)

- `payroll.clawback.read`, `payroll.clawback.manage` added to the manifest permissions + the
  `payroll_admin` role block (for fresh enables). Existing tenants need a **grant migration**
  mirroring `0003_payslip_read_own_grant.py`: `get_or_create` the `payroll_admin` Role +
  `RolePermission.get_or_create` the two codes (idempotent). `sync_catalog`/`install_module`
  registers the Permission catalog rows from the manifest but does NOT grant them, so the
  migration is required.
- `GET /clawbacks?employee_id=&status=` (read); `POST /clawbacks/{id}/approve` (body
  `{instalment}`), `POST /clawbacks/{id}/cancel` (manage).

## Frontend

A **Clawbacks** screen (gated `payroll.clawback.read`): list obligations (employee, source
period, amount, balance, status) with Approve (SidePanel sets instalment) and Cancel actions
(manage). Route + nav + manifest menu entry. Payslip detail shows the `clawback` deduction line.

## Non-goals / v1 boundary

- One open obligation per source period; a further overpayment on the same period is detected
  only after the first closes/cancels (mirrors arrears' incremental handling).
- Approval is a gated command, not the workflow engine (natural follow-up, flagged).
- No statutory instalment-ceiling rules (e.g. legal max % of pay) beyond the min_net floor and
  the admin-set instalment — a tax/compliance-era concern.

## Engineering constraints

Money = `Decimal` NUMERIC(19,4), ROUND_HALF_UP, quantized to `pay_group.rounding`; never float.
Salary/amounts out of events/logs/errors. Reads in `queries.py`. House style (no module
docstrings, terse docstrings, minimal comments, no underscore-prefixed new helpers, imports at
module top incl. migrations, enums not literals). `min_net=0` / no active clawbacks leaves
existing payslips unchanged. Backend tests on real PostgreSQL.

## What's left to the builder

- Migration numbering (payroll 0012 model + reserve/seed marker — combined or split).
- Whether detection also runs on a standalone admin "scan" endpoint or only at compute (default:
  only at compute, auto).
- Exact clawback-vs-loan tie-break within equal priority (none share a priority, so moot).
