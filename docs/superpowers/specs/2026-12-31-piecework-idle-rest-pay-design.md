# Piecework — idle / rest-break (non-productive time) pay — design

## Intent
Pay a piece worker for non-productive time — rest/recovery breaks, waiting, setup — **separately** at
no less than the minimum wage, instead of leaving it unpaid because no pieces were produced during it.

## Decision / calls (flagged for review)
- Non-productive time is captured as **`idle_hours`** on the existing daily `WorkedHours` log (next to
  regular `hours` and `overtime_hours`). It is **separate** from productive hours: the minimum-wage
  make-up floor still works on productive `worked_hours`; idle time is paid on top.
- Idle pay is an **editable FORMULA component** `idle_pay = idle_hours * min_wage_hourly` (default pays
  exactly the minimum wage for idle time; a tenant can edit to a higher idle rate). Taxable, not
  prorated, excluded from the entitlement baseline (period-actual, like piece/make-up/OT).
- `idle_hours` comes from the piecework `WorkedHours` log (attendance has no idle concept); exposed via
  `PieceworkProvider` (additive → **1.2.0**).

## Non-goals
- Deriving idle time automatically (shift length − productive time) — it's logged explicitly this slice.
- A distinct per-tenant idle-rate config object (the formula literal is the knob; default = min wage).
- Jurisdiction-specific rest-break rules beyond "≥ minimum wage".

## What gets built
### piecework
- **Model**: add `idle_hours` (Decimal 7,2, default 0) to `WorkedHours`; migration `0006`.
- **commands/queries/types/API**: `log_worked_hours` + `WorkedHoursIn`/`Out` carry `idle_hours`;
  `queries.idle_hours(employee, start, end)` sums it.
- **PieceworkProvider → 1.2.0**: add `idle_hours(employee, start, end)`. Bump contract/register/manifest.

### payroll
- **Engine**: in `prepare_calc`, inject `idle_hours` into the namespace from the PieceworkProvider
  (`capabilities.get(PieceworkProvider, range=">=1.2.0", optional=True)`); default 0 when absent. Bump
  the payroll consume to `>=1.2.0`.
- **Seed**: `idle_pay` FORMULA earning component (`idle_hours * min_wage_hourly`); add `idle_pay` to
  `EXCLUDED_FROM_ENTITLEMENT`; data migration `0023` seeds it for existing tenants.
- No other engine change — like make-up/OT, idle_pay is a structure component a piece-worker structure includes.

### FE
- The **Worked hours** screen gains an Idle-hours field; the list shows it.

## Tests
- `idle_pay = idle_hours × min_wage_hourly` end-to-end (compute_payslip): idle time with zero pieces
  still pays ≥ min wage; combined with piece + make-up the lines stack.
- Excluded from entitlement (no spurious clawback on recompute).
- `WorkedHours.idle_hours` round-trips through the API; `PieceworkProvider.idle_hours` sums the window.
- FE Worked-hours form submits `idle_hours`.

## What's left to the builder
- Default idle rate = `min_wage_hourly` in the seeded formula (editable).
- `idle_hours` injected as 0 when no piecework provider / no minimum wage (make-up warning already covers the latter).
