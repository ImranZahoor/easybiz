# Piecework — rejected / rework units (pay on accepted output) — design

## Intent
Pay piece-rate workers only for **accepted** (inspection-passed) pieces. QC logs rejects against a
worker's production; piece pay becomes `Σ(produced − rejected) × rate-at-work_date`. Critically, a
reject lowers *pay* but never the *hours worked*, so the minimum-wage make-up floor (phase 6) still
guarantees the legal minimum — a worker with high scrap is topped up, not shorted below the floor.

## Decisions taken (owner, this session)
- **Scope:** rejected/rework units, chosen as the next slice.
- **Rework:** self-fix, unpaid. Only net-accepted pieces are paid, once. A rejected piece that is
  reworked and passes is **un-rejected** (the rejection is reduced/deleted) — there is no separate
  rework rate or rework log.
- **Representation (my call):** a separate, idempotent **Rejection** log, leaving `ProductionEntry`
  immutable — symmetric with production and worked-hours, and it yields clean reject-rate reporting.

## Why now
Garment QC rejects a share of output; paying on gross output overpays for scrap, and naively docking
pay by deleting production would also erase the hours that anchor the wage floor. The hours/pay
separation built in phase 6 makes "reject reduces pay, hours stay" fall out correctly.

## Goals
- QC can log a rejected quantity for a worker × operation × day, with an optional reason.
- `piece_pay` counts only net-accepted pieces; the `piecework` payslip earning and the make-up floor
  both follow automatically (no change to the make-up/OT formulas).
- Rejections are idempotent (replayed ingest/double-submit doesn't double-count) and reversible
  (delete a rejection when rework passes).
- A worker whose accepted output falls below the wage floor is topped up by make-up — verified.

## Non-goals (later)
- A rework **rate** / rework pay (owner chose self-fix-unpaid).
- Per-piece defect tracking, defect taxonomy/analytics beyond a free-text reason.
- Reject-rate dashboards/datasets (the list screen shows rejects; a reporting dataset is a follow-up).
- Late rejects discovered after a period is **paid** (clawback interaction) — out of scope; rejections
  are expected to be logged before that period's pay run, same timing assumption as production.

## Anti-goals
- A reject reducing or erasing **hours** (would break the wage floor). Rejections touch only piece pay.
- Mutating `ProductionEntry` for a reject (breaks immutability/audit; blocks clean reject reporting).
- Piece pay going **negative** when rejects exceed production for an operation (clamp at zero).

## Constraints (ERP core principles)
- Module-owned: `Rejection` lives in `piecework`; payroll consumes only `PieceworkProvider.piece_pay`
  (unchanged signature — behaviour refined). No cross-module imports.
- Effective-dated rate resolution reused: a rejection carries the production `work_date`, so the
  rejected quantity is valued at the **same** effective rate as the pieces it cancels.
- Idempotent uniform shape (`source_key` unique) like `ProductionEntry`/`WorkedHours`.
- House style; command/query segregation; seed-on-enable (no new seed needed).

## Approaches considered
**A. Separate Rejection log (CHOSEN).** `Rejection(employee_id, operation_code, quantity, work_date,
reason, source_key)`. `piece_pay = Σ produced×rate − Σ rejected×rate`, rate resolved at each row's
`work_date`. Production immutable; rejections are their own idempotent, reversible log; reject-rate =
Σrejected/Σproduced per operation is a trivial future query. Cons: piece_pay must net two logs.

**B. `accepted_quantity` column on `ProductionEntry`.** Pay = Σ accepted×rate. Fewer rows, but mutates
production on every QC update (loses immutability + the "who rejected what, when, why" trail), and a
reject that spans/aggregates differently from the original entry doesn't fit. Rejected.

**C. Negative-quantity production corrections.** Already possible, but conflates "logged by mistake"
with "produced then failed QC" — no reason, no reject-rate, confusing audit. Rejected.

## What gets built

### piecework module
- **`Rejection`** model: `id`, `employee_id` (indexed), `operation_code`, `quantity` (MONEY, the
  rejected count), `work_date` (indexed, the production day — fixes the rate), `reason` (CharField,
  blank), `source_key` (unique), `created_at`. `db_table = piecework_rejection`. Migration `0003`.
- **commands**: `log_rejection(employee_id, operation_code, quantity, work_date, reason="", *, actor_id,
  source_key=None)` (idempotent via `source_key`, `IntegrityError` → existing row) and
  `delete_rejection(id, *, actor_id)` (un-reject on passed rework). Audit each.
- **queries**: `list_rejections(employee_id=None, start=None, end=None)`; update **`piece_pay`** to
  subtract `Σ rejected×rate-at-work_date`, clamped at `max(0, …)`. Reuse the existing `_rate_at` /
  version-batch logic so rejects value at the same effective rate as production.
- **`PieceworkProvider`** unchanged (signature same; `piece_pay` just returns the netted value). No
  contract-version bump.
- **API**: `GET /piecework/rejections` (`piecework.production.read`), `POST` + `DELETE`
  (`piecework.production.manage`), mirroring production (optional `source_key`, 2dp-normalized out).
- **FE**: a **Rejections** screen under Payroll (worker × operation × date × qty × reason; SidePanel
  form with a per-open idempotency `source_key`; DataGrid toolbar action; delete to un-reject).

### No payroll change
`compute_payslip` already reads `PieceworkProvider.piece_pay`; netting happens inside piecework.
make-up/OT formulas and the entitlement exclusion are unchanged. A reject lowers `piece_pay`, the
`piecework` line shrinks, and if that drops the worker below `min_wage_hourly × hours`, `piece_makeup`
rises — the floor is preserved with no new engine code.

### Tests (full-stack)
- `piece_pay` nets rejects: produce 100 @5, reject 30 → 350; reject valued at the rate effective on
  its `work_date` across a rate change; rejects exceeding production clamp piece_pay at 0.
- Reject lowers the `piecework` line and raises `piece_makeup` so gross stays at the wage floor
  (the hours-intact guarantee) — end-to-end `compute_payslip`.
- `delete_rejection` restores pay (rework passed).
- API: idempotent `source_key`, permission split (read vs manage), delete + 404.
- FE Rejections screen submits with a `ui:` source_key.

## What's left to the builder (my calls)
- `reason` is free text (no taxonomy this slice).
- Clamp `piece_pay` at 0 at the total level (simplest); per-operation clamping is unnecessary given
  rejects can't legitimately exceed production.
- The Rejections screen's operation picker lists active operations (like Production).
