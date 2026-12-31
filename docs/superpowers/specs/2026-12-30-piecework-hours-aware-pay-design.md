# Piecework phase 6 — hours-aware pay (minimum-wage make-up + overtime premium) — design

## Intent
Make piece-rate pay legally compliant for the hours a worker actually worked:

1. **Minimum-wage make-up pay** — guarantee each piece worker at least the minimum wage for the hours worked in a pay period. If piece earnings fall short of `minimum_wage_hourly × hours_worked`, pay the shortfall as a **make-up** earning; if piece earnings exceed it, the worker keeps the higher amount (no claw-down).
2. **Overtime premium on piece work** — a pure piece worker today earns **no** overtime premium (the seeded `overtime` formula is `basic/…`, and a piece worker has no `basic`, so it is zero). Pay an OT premium for approved overtime hours at an ordinary hourly rate × a statutory multiplier (Pakistan default **2×**).

This is the "phase 6 floor interaction" the piecework design doc
(`2026-12-30-payroll-phase5-piecework-design.md`) explicitly deferred. It is the first of several
hours/quality slices; see Non-goals for the rest.

## Why now
Owner has run garment factories and confirmed the real practice: workers clock attendance; over the
standard hours they must reach the minimum wage; a shortfall is topped up (make-up) and high performers
keep their higher piece earnings; overtime is paid at a premium. The current engine does neither for a
pure piece worker, so piece payroll is not yet lawful to run.

## Decisions taken (owner, this session)
- **Scope/order:** make-up + OT first; idle/rest-break, rejected/rework, group/team, and units-of-measure are later slices.
- **Hours source:** use the attendance module's hours (`WorkedTimeProvider`) when the worker is on it; otherwise a piecework-captured daily worked-hours figure. Works with or without attendance (the module's founding principle).
- **OT method (seeded default):** statutory multiplier — ordinary hourly = `max(piece-derived hourly, minimum-wage hourly)`, OT pay = ordinary hourly × (multiplier − 1) × approved OT hours, multiplier default 2 (PK). Editable.
- **Guarantee basis:** per pay period (compare period piece earnings to `min_wage_hourly × period hours`). Not per day (per-day would need per-day hours + output; the hours providers return period totals).

## Goals
- A pure piece worker's payslip includes a **make-up** line when piece earnings < minimum wage for hours worked, and an **OT premium** line for approved overtime — both taxable, both feeding gross/net.
- The make-up and OT rules are **tenant-editable formula components** seeded with a Pakistan default, not engine-hardcoded jurisdiction logic — same mechanism as the existing `overtime` component.
- Minimum wage is a **per-tenant, effective-dated** value an admin can maintain.
- Works whether or not the attendance module is enabled.

## Non-goals (later slices, unchanged by this one)
- Idle / non-productive / rest-break pay (CA §226.2-style) — needs a non-productive-time concept.
- Rejected / rework units (accepted-output pay) — a quality/acceptance concept on production.
- Group / team piecework allocation.
- Units of measure (bundles/dozens conversion).
- Per-day minimum-wage guarantee (period only here).
- Changing how approved overtime **hours** are determined (that stays in attendance; we only consume them).

## Anti-goals (would make this a failure even if it "works")
- Hardcoding FLSA or Pakistan formulas in `engine.py` (violates the multi-country, tenant-config principle).
- Piecework importing payroll/statutory, or payroll reading piecework tables directly (violates module boundaries — cross-module only via capability contracts + UUIDs).
- Make-up/OT driving spurious clawbacks or arrears on recompute (they are period-actuals, like `piecework`).
- Silently paying **zero** make-up/OT when hours are simply unavailable without surfacing it.

## Constraints (ERP core principles — binding)
- Module system: `piecework` and `payroll` stay separate; consumption via `WorkedTimeProvider`, `PieceworkProvider`, and the (new) minimum-wage read — all within `payroll`/`piecework`, no cross-module imports.
- Headless engine: `engine.py` only **injects derived inputs** into the formula namespace; the pay math lives in editable `PayComponent` formulas.
- Effective-dated everything; command/query segregation; seed-on-enable with a single source of truth; terse comments / no module docstrings.
- Contract versioning: additive methods bump `PieceworkProvider` to **1.1.0** (consumers request `>=1.0.0`).

## Approaches considered
**A. Formula-component based (CHOSEN).** The engine injects `piece_pay`, `worked_hours`, `overtime_hours`, `min_wage_hourly`, `piece_hourly` into the formula namespace. `piece_makeup` and `piece_ot_premium` are seeded **FORMULA** `PayComponent`s (editable) that a piece-worker `SalaryStructure` includes, exactly like the existing `overtime` component. The formula evaluator already supports `min`/`max`/`round` and per-component `limits` clamps, so both rules are expressible:
- `piece_makeup = max(0, min_wage_hourly * worked_hours - piece_pay)` (or `limits:{min:0}`).
- `piece_ot_premium = max(piece_hourly, min_wage_hourly) * (2 - 1) * overtime_hours` (the `2` is the editable multiplier; premium portion is `mult − 1` because straight-time for OT units is already in `piece_pay`).
Pros: multi-country, zero jurisdiction logic in the engine, consistent with existing OT, admin-tunable. Cons: relies on the structure including the components (the tenant-config model — a feature, not a bug).

**B. Hardcode make-up/OT in `engine.py`.** Rejected — carries jurisdiction rules in the engine, violates the multi-country/tenant-config principle.

**C. Compute inside the piecework module and fold into `piece_pay`.** Rejected — piecework would need minimum-wage, hours, and OT-policy knowledge, forcing cross-module coupling it must not have.

**Hours fallback sub-approach:** piecework owns a daily `WorkedHours` log (CHOSEN) exposed via new provider methods — vs reusing `PayrollInput` (rejected: payroll-owned and generic, obscures intent). Payroll prefers `WorkedTimeProvider`, falls back to the piecework log, and if neither yields hours it **skips** make-up/OT and logs a warning (never silently pays zero as if lawful).

## What gets built

### piecework module
- **`WorkedHours`** model — daily worked-hours per worker: `employee_id` (indexed), `work_date` (indexed), `hours` (regular), `overtime_hours` (default 0), `source_key` (unique, idempotent ingest), `created_at`. `db_table = piecework_worked_hours`. This is the fallback hours source for factories without the attendance module.
- **Commands/queries/API** mirroring production: `log_worked_hours` (idempotent via `source_key`, `IntegrityError` → existing row), `delete_worked_hours`, `list_worked_hours`; `GET/POST/DELETE /piecework/worked-hours` under `piecework.production.read`/`.manage`.
- **`PieceworkProvider` → 1.1.0** (additive): add `worked_hours(employee_id, start, end) -> Decimal` and `overtime_hours(employee_id, start, end) -> Decimal`, summing the `WorkedHours` log over the window. Bump in lockstep: `contracts.py` `__contract_version__ = "1.1.0"`, `providers.py` `register(..., version="1.1.0")`, piecework `manifest.json` `provides → 1.1.0`. Payroll must **declare** the consume it already performs: add `{"contract":"PieceworkProvider","range":">=1.1.0","optional":true}` to payroll `manifest.json`, and `capabilities.get(PieceworkProvider, range=">=1.1.0", optional=True)` (not `>=1.0.0` — the new methods don't exist on a 1.0.0 impl).
- **FE**: a **Worked hours** screen (worker × date × hours/OT), same shape as Production (SidePanel form, DataGrid toolbar action), grouped under Payroll in the sidebar like the other piecework screens.

### payroll module
- **Minimum wage — single source of truth, no new model.** The minimum wage already lives in exactly one place: a `StatutoryScheme` with `base = "minimum_wage"` holds the monthly figure in `base_amount` (EOBI's seeded row = 40000, seed.py:~91), and `tax.scheme_amounts` already reads it there (tax.py:~44). For a `minimum_wage`-based scheme, `base_amount` **is** the statutory minimum wage by definition. Add a query **`minimum_wage(as_of) -> Decimal | None`** = the `base_amount` of the effective `StatutoryScheme`(s) with `base = MINIMUM_WAGE` (if several carry different values, the **max** — most protective; they should agree). The make-up floor reads this, so editing the minimum wage in the existing **Statutory schemes** screen updates both EOBI's contribution base and the make-up floor at once. No `MinimumWage` model, no new admin screen, no duplicated "40000". If no `minimum_wage`-based scheme exists, `minimum_wage` returns `None` ⇒ make-up is skipped + warned (never a silent zero). (Builder: confirm `StatutoryScheme`'s effective-dating field and mirror the engine's existing effective-scheme selection.)
- **Seed** `piece_makeup` and `piece_ot_premium` as FORMULA earning `PayComponent`s (taxable, **not** prorated), via the existing seed loop (single source of truth). Seed a demo **piece-worker `SalaryStructure`** that includes `piecework`(marker)/`piece_makeup`/`piece_ot_premium`, **and seed demo `WorkedHours` rows for that worker** (as well as production) — otherwise, like the `overtime` component which the demo leaves out of structures (seed_payroll_demo.py:~57), the lines would warn/skip or compute 0 and the demo wouldn't show the feature.
- **Engine injection — must happen in `prepare_calc`, before the FORMULA eval loop** (builder-check finding, critical). `prepare_calc` (engine.py:~210) builds the namespace and then immediately evaluates every structure FORMULA component (engine.py:~227). `piece_pay` is currently resolved later, in `compute_payslip` (engine.py:~580), only as an `extra_earnings` line dict — so it is **not** a namespace name at eval time and a `piece_makeup` formula would throw `unknown name`. Therefore: **relocate** the `PieceworkProvider` / `WorkedTimeProvider` / `minimum_wage(as_of)` reads into `prepare_calc`, injecting these names into the namespace before the eval loop:
  - `piece_pay` — from `PieceworkProvider` (present ⇒ its value, else 0). The `piecework` earning **line** is still emitted in `compute_payslip` as today (from the same value); only the namespace **input** moves earlier.
  - `ot_hours` — resolved once: `WorkedTimeProvider.approved_overtime_hours` when attendance is present and hours > 0 (matches the existing engine.py:205 name), else `PieceworkProvider.overtime_hours` (fallback), else 0. One name (`ot_hours`), used verbatim in the seeded OT formula.
  - `worked_hours` — `WorkedTimeProvider.worked_hours` (regular, excludes OT) when attendance present and > 0, else `PieceworkProvider.worked_hours`, else skip make-up/OT + log a warning (never silently pay zero as lawful).
  - `min_wage_period` = `minimum_wage(as_of)` (the statutory `minimum_wage`-scheme `base_amount`); `min_wage_hourly` = `min_wage_period / (hours_per_day * divisor_days)`. If `None`, skip make-up/OT + warn.
  - `piece_hourly` = `piece_pay / (worked_hours + ot_hours)`, guarded (0 when no hours).
- **Entitlement exclusion in TWO places** (builder-check finding, critical — avoids the spurious-clawback anti-goal). `piece_makeup`/`piece_ot_premium` are **structure** components, so unlike the `piecework` extra-earnings line they flow through `shadow_entitlement` → `build_result(for_entitlement=True)` (engine.py:~447), whose earning sum (engine.py:~262) has no code exclusion. Excluding them only in `entitlement_of` (engine.py:459) would leave the shadow baseline including them while the stored baseline excludes them ⇒ a positive delta every recompute ⇒ clawbacks/arrears. Fix: define a single shared `EXCLUDED_FROM_ENTITLEMENT` marker set (adding `piece_makeup`, `piece_ot_premium` to the existing `piecework`/loan/arrears/etc.) and apply it in **both** `entitlement_of` and the `for_entitlement` earning sum in `build_result`.

### Tests (full-stack, mirroring `test_piecework_e2e.py`)
- Make-up pays the shortfall: low output + hours ⇒ `piece_makeup = min_wage_hourly*hours − piece_pay`; high output ⇒ no make-up, worker keeps piece pay.
- OT premium: approved OT hours ⇒ premium at ordinary hourly × (mult−1); no OT ⇒ none.
- Hours resolution: attendance present ⇒ its hours win; attendance absent ⇒ piecework `WorkedHours` used; neither ⇒ no make-up/OT line + a warning (payslip still computes).
- Taxable + in gross/net; second run raises no clawback (entitlement exclusion); payslip unchanged when piecework module absent.
- `WorkedHours` API: idempotent `source_key`, permission matrix, delete/404.
- Minimum-wage effective-dating: a mid-year raise changes the hourly floor for later periods.

## What's left to the builder (my calls, flagged for review)
- Exact seeded formula strings and whether the OT multiplier lives as a literal in the formula (follows the existing `overtime` precedent) vs a component `config` value — builder picks the one that reads cleanest; default literal `2`.
- Whether `overtime_hours` is a new namespace name or reuse of the existing `ot_hours` — one name, used consistently in the seeded formula.
- If several `minimum_wage`-based schemes ever carry different `base_amount`s, `minimum_wage(as_of)` takes the **max** (most protective); normally there is one.
- Field precision for `WorkedHours.hours` (reuse the MONEY-style `DecimalField` or a 2-dp hours field) — default a 2-dp hours field.
