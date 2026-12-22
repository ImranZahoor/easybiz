# Payroll: minimum-net floor + deduction carry-forward — Design

## Intent / why

Minimum-wage protection. An employee's net pay for a period must not be driven below a
configured floor by *deferrable* deductions (loans, advances, future garnishments, voluntary
deductions). When a deduction would breach the floor, the unaffordable portion is **deferred
and carried forward** — recovered in later periods rather than silently dropped. This
generalizes the engine's existing zero-net-floor to a configurable positive floor, and
introduces a persistent carry-forward ledger so deferred amounts roll forward until recovered.

This is approach **B** (general ledger) chosen deliberately over the loan-only approach:
the next epic (tax/statutory) and a future garnishment feature need exactly this machinery
— a priority chain of deductions, a per-component "may defer" switch, and a ledger for
amounts owed-but-not-yet-taken. Building it now means those slices extend this seam instead
of retrofitting it.

## Decisions (confirmed with the user)

- **Loans stay on their own mechanism** (`EmployeeLoan.balance` + `recover_loans`) — not folded
  into the new ledger — so the shipped, reviewed loan slice does not regress. Loans still
  *participate in the shared floor + priority chain*: when the floor bites, a loan simply
  collects less this period and its balance rolls forward as it already does. The new ledger
  is only for non-loan deferred deductions.
- **Per-component config**: a deduction `PayComponent` gains `deferrable: bool` and
  `deferral_priority: int`. When the floor forces deferral, the deduction with the **largest
  `deferral_priority` is given up first** (ties broken by descending component sequence —
  later-in-sequence defers first). Admin sets e.g. loan=90, garnishment=50, insurance=100.
- **Floor amount** lives on the pay-group: `PayGroup.min_net` (Decimal, default 0), **prorated
  by the service `factor`** the engine already computes (a half-month joiner gets a half floor).
- **`max_deduction_pct` governs the whole deferrable chain, mandatory counted first.** The %
  ceiling is on *total* deductions: non-deferrable deductions are taken first and consumed from
  it, then loans + deferrable deductions draw from `min(pct_room, floor_room)`. Reproduces
  today's math exactly at the default (`pct_room = cap − taken_nondef`, which equals today's
  `cap − mandatory` when every structure deduction is non-deferrable and the deferrable chain is
  loans only). Both `pct_room` and `floor_room` are decremented per collected deferrable line.
- **`deferrable`/`deferral_priority` freeze once a component has paid history.**
  `validate_component`/`update_component` reject changing either field on a component whose
  version already appears on a PAID payslip line; reclassification is done by adding a new
  effective-dated component version applying to future periods only. This stops an in-place
  reclassification from retroactively moving a prior period in/out of entitlement and
  manufacturing spurious arrears. (Amount/other edits keep their current in-place behavior —
  a back-dated *amount* change SHOULD create arrears; a *classification* change should not.)

## Goals

- `PayGroup.min_net` floor, prorated by service factor; `min_net=0` reproduces today's behavior
  exactly (regression-proof default).
- `PayComponent.deferrable` + `PayComponent.deferral_priority`, effective-dated like the rest
  of a component.
- One floor algorithm over the whole deduction chain (non-deferrable structure deductions →
  deferrable structure deductions → loans), deferring in priority order so net ≥ floor.
- A `DeductionCarryForward` ledger (per-event rows, FIFO recovery) for deferred **non-loan**
  deductions. Loans keep `balance` as their carry-forward vehicle.
- Deferral and recovery **commit only at `mark_paid`** (consistent with loans/arrears) —
  compute records intent on the payslip lines; reconcile mutates the ledger.
- Recovered carry-forward shows as transparent `carryforward` deduction lines.
- **Entitlement is invariant to deferral timing**: all deferrable deductions (loans, arrears,
  carry-forward, and deferrable structure deductions) are excluded from the entitlement that
  arrears compares, so deferring a deduction never manufactures a spurious arrears top-up.

## Non-goals

- Statutory/tax deductions (next epic) — but the priority chain + `deferrable` flag are the
  hooks they will slot into.
- Garnishment-specific metadata (court refs, employer fees) — the ledger is general enough to
  carry it later.
- Formula/table-based floors (`min_net` is a flat amount); per-employee floor override.
- Expiry or accumulation caps on carried-forward debt (it accrues until recovered).

## Anti-goals

- Do not regress the loan slice or the arrears slice.
- Do not silently drop a deferrable deduction — every deferred amount is recorded and rolls
  forward.
- Deferrable deductions must not push net below the floor. **Non-deferrable** deductions are
  mandatory and may still take net below the floor, down to the existing physical zero-floor
  (you cannot deduct money that is not there).

## The floor algorithm

Computed inside `build_result`, after all desired deduction amounts (structure + recovered
carry-forward + loans) are laid down, replacing the current ad-hoc loan `cap_room` /
per-deduction available cap with one pass:

1. `gross = Σ earnings`.
2. **Non-deferrable deductions** are taken first, each physically capped at the earnings still
   available (the existing zero-floor cap — unchanged). Let `taken_nondef` be their total.
3. `floor = money(pay_group.min_net * factor, pay_group.rounding)`.
4. Two pools, both drawn by the deferrable chain and both decremented per collected line:
   - `floor_room = max(gross − taken_nondef − floor, 0)` — keeps net ≥ floor.
   - `pct_room = max(pay_group.max_deduction_pct * gross − taken_nondef, 0)` — the % ceiling on
     total deductions (mandatory already counted via `taken_nondef`).
5. Walk the deferrable deductions in **collect order** (ascending `deferral_priority`, i.e. the
   *reverse* of defer order; intra-loan ties by the engine's existing creation-order `seq`):
   assign each `collected = min(desired, floor_room, pct_room)`, then decrement **both** pools by
   `collected`. The remainder `desired − collected` is **deferred**:
   - **loan line** → collect less; the uncollected amount rolls via `EmployeeLoan.balance`
     (already handled by `recover_loans`). Loan lines inherit `deferral_priority` from the loan
     marker component. Decrementing both pools per loan preserves today's single-pool math
     exactly (`min(a−c, b−c) = min(a,b) − c`).
   - **structure / carryforward line** → the line amount becomes `collected`; the deferred delta
     is annotated on the line's `resolved_config` (`deferred`, `deferred_component`) for
     `mark_paid` to ledger.
6. `net = gross − taken_nondef − Σ collected_deferrable`.

`min_net=0` with no deferrable structure components collapses this to today's math
(loan `cap_room = min(cap − mandatory, gross − mandatory)`), so existing payslips are
unchanged.

## Carry-forward recovery (next period)

At compute, load the employee's open `DeductionCarryForward` rows and emit, before the loan
block, one `carryforward` **deduction** line with `desired = Σ open balances` (recover greedily
— no installment schedule). The line is itself deferrable with a defer-first priority, so it
only draws from `room` and can defer again if the period is still tight. `resolved_config`
lists the source rows it is recovering.

Like loans and arrears, recovery is **shadow-safe**: `build_result` takes the recovery lines as
a parameter (empty in `shadow_entitlement`), so the arrears shadow never recovers carry-forward.

## Entitlement invariance (arrears interaction)

Arrears compares a period's *entitlement* recomputed-now against its settled baseline.
Entitlement must not move when a deduction is merely deferred. Therefore **entitlement =
earnings − non-deferrable deductions**:

- `PayslipLine` gains a stored `deferrable: bool` (set at compute from the component spec),
  for transparency and FE display. **It needs no data backfill** and entitlement does **not**
  key off it alone (see below), so existing rows keep their default `False` harmlessly.
- `entitlement_of(payslip)`: keep the existing **code-based** skip of
  `component_code in ("loan", "arrears", "carryforward")` (these are earnings/deductions that
  are not part of period entitlement — note `arrears` is an *earning* and must not be summed in),
  **and additionally** skip any DEDUCTION line with `line.deferrable`. The marker codes stay
  code-skipped (not column-dependent), so no backfill of the new column is required.
- `shadow_entitlement`: call `build_result(..., for_entitlement=True)` — a new flag that excludes
  **all** deferrable lines (loans, carry-forward, and deferrable structure deductions) from the
  returned net and skips the floor deferral entirely, yielding `gross − non-deferrable
  deductions` on desired amounts. The empty-`active_loans` trick alone is insufficient because
  deferrable *structure* deductions come from the salary structure, not a passed-in list — the
  flag is what makes shadow match `entitlement_of` period over period.

## Data model

**`DeductionCarryForward`** (new): `id`, `employee_id: UUID`, `component_code: str`
(source deduction), `source_payslip_id: UUID`, `original_amount: Decimal(19,4)`,
`balance: Decimal(19,4)`, `status` (`open`/`closed`), `created_at`. One row per deferral event;
recovery reduces open rows **FIFO** (oldest `created_at` first); a row closes at zero balance.

**`PayGroup`**: `+ min_net: Decimal(19,4) default 0` (validated ≥ 0).

**`PayComponent`**: `+ deferrable: bool default False`, `+ deferral_priority: int default 100`.

**`PayslipLine`**: `+ deferrable: bool default False`.

## Reconcile at `mark_paid` (after `recover_loans`, `settle_arrears`)

- `recover_carryforward(slip)`: for each `carryforward` line, reduce open ledger rows FIFO by
  `min(line.amount, live balances)`, reconciling against live balances (overlapping-run safety,
  exactly like `recover_loans`); shrink the line + fix totals if a row was already recovered
  elsewhere; close rows at zero.
- `defer_deductions(slip)`: for each deferrable **structure** deduction line carrying a
  `deferred > 0` annotation, create a `DeductionCarryForward` row (`original_amount = balance =
  deferred`). Carry-forward recovery lines (`code=carryforward`) are **not** re-deferred —
  under-recovery just leaves the existing rows' balances.

## Markers, reserved names, seed

- Reserve `carryforward` in `RESERVED_NAMES`; seed a `carryforward` marker `PayComponent`
  (kind=deduction, `deferrable=True`, defer-first priority) in `seed_defaults` + a migration,
  mirroring the `loan`/`arrears` markers.

## API / FE surface

- `min_net` added to pay-group create/update DTOs + `validate_pay_group` (≥ 0); surfaced on the
  PayGroups screen.
- `deferrable` + `deferral_priority` added to component DTOs; surfaced on the Components editor
  (only meaningful for deduction components).
- A read-only "Carry-forward" view under payroll listing open ledger rows per employee
  (balance, source period) — gated `payroll.loan.read` (same bucket as loans/advances).
  *(FE breadth confirmed in plan; may land as a follow-up line item if the slice is large.)*

## Approaches considered

- **A — loan/advance floor only** (rejected by the user): smallest change, but only loans ever
  defer; garnishments/voluntary deductions and statutory have no carry-forward vehicle. Would
  need a retrofit when tax arrives.
- **B — general carry-forward ledger** (chosen): a per-component deferrable flag + priority
  chain + a ledger. More machinery now, but it is the shape tax/statutory and garnishment
  extend rather than replace.
- **C — cap deferrable deductions at the floor with no carry-forward** (rejected): simplest, but
  silently drops the employer's deduction — unacceptable.

## Ordering / edge notes (builder-settled)

- `defer_deductions` runs **after** `recover_loans`/`settle_arrears` in `mark_paid`; it only
  writes ledger rows from line annotations (never touches amounts), so it cannot perturb the
  run-total re-aggregation. `recover_carryforward` reconciles against **live** ledger balances
  FIFO and fixes slip totals exactly like `recover_loans`, then the existing run re-aggregation
  picks it up. Overlapping-run double-ledger is impossible (`uniq_payslip_emp_group_period` +
  status-guarded `select_for_update` `mark_paid`).
- The floor is a compute-time decision on pre-arrears `gross` (arrears is appended after
  `build_result`, as today); a loan forgiven between compute and pay frees net that
  carry-forward won't opportunistically reclaim — acceptable, consistent with the loan/arrears
  philosophy. One-line comment.
- Skip emitting a zero-amount carry-forward line when `room` is already exhausted.

## What's left to the builder

- Exact migration ordering (payroll 0010 schema + 0011 carryforward marker seed, or combined).
- Whether the carry-forward FE read view ships in this slice or as an immediate follow-up
  (sized in the plan).
- Test matrix for the floor algorithm's boundary cases (floor exactly met, floor unreachable
  because earnings < floor, mixed deferrable/non-deferrable, proration, recovery-then-defer,
  pct-cap vs floor whichever binds first).
