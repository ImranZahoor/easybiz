# Payroll phase 5 — piecework module — design

## Intent
Pay piece-rate workers by production: different **operations** carry different per-unit rates (stitch collar = Rs X/pc, hem = Rs Y/pc), workers' **production** is logged (worker × operation × qty × date), and payroll adds the piece pay (Σ qty×rate) to the payslip. The garment/factory core of phase 5. Contractors (non-employee payees/payables) are a separate follow-up.

## Key constraint (owner): work with OR without a production module
There is no production/manufacturing module today, and there may be one later. So:
- **Now:** production is entered **manually** (a sheet-entry screen + API) — piecework is fully usable standalone.
- **Later:** a production module feeds the *same* `ProductionEntry` shape via an **ingest extension point** (`piecework.ingest_adaptors`, mirroring attendance's device adaptors) — piecework never depends on it.
Piecework is its **own optional module** that **provides a capability payroll consumes optionally** — exactly how attendance provides `WorkedTimeProvider`. Payroll works unchanged when piecework isn't enabled.

## Module: `easybiz/modules/piecework/`
Mirrors the attendance module conventions (manifest provides/consumes/extension_points, `providers.py` auto-registers the capability, effective-dated catalog, uniform idempotent input shape).

- **`Operation`** — effective-dated piece-rate operation (`code`, `name`, `rate` per unit, `effective_from`, `is_active`). A rate change is a new effective-dated row (same pattern as `PayComponent`/`EmployeeSalary`), with a **`UniqueConstraint(["code","effective_from"])`** (mirrors `uniq_component_code_from`) so a code has one rate per date. Resolved by a **local 3-line `effective(qs, as_of)`** helper — the payroll one lives in `payroll.engine` and piecework must not import payroll (payroll depends on piecework, not the reverse). `code` is the stable key.
- **`ProductionEntry`** — uniform production record (`id`, `employee_id`, `operation_code`, `quantity`, `work_date` (indexed), `source_key` unique for idempotent ingest, `created_at`) — same shape/discipline as `PayrollInput`/attendance `Punch` (a replayed entry counts once; no tenant column — schema isolation; queried by `work_date` in `[start,end]`).
- **`PieceworkProvider`** (new contract in `core/contracts.py`): `piece_pay(employee_id, start, end) -> Decimal` = Σ over the worker's production entries in `[start,end]` of `quantity × (operation rate effective at the entry's work_date)`. Registered in `piecework/providers.py`.
- **Extension point** `piecework.ingest_adaptors` (contract `IngestAdaptor`, declared like attendance) — the seam a future production module plugs into; the manual-entry command is the built-in path now.
- **Manifest**: provides `PieceworkProvider`; consumes `EmployeeProvider` (optional, for names); permissions `piecework.operation.manage`, `piecework.production.read`, `piecework.production.manage`; menu Operations, Production.

## Payroll consumption (optional, mirrors attendance OT)
- Payroll seeds a `piecework` **earning marker** component (taxable, not prorated — piece pay is for actual units produced), like the existing arrears/loan/statutory markers.
- In `compute_payslip`, after arrears, if `capabilities.get(PieceworkProvider, optional=True)` is present, compute `piece_pay(employee_id, window_start, window_end)`; when > 0, inject a `piecework` earning line (shown, taxable) via the existing `extra_earnings` path — so it lands in the taxable base + net, exactly like arrears. No piecework provider / no production → payslip unchanged.
- Not gated on `worker_type`: piece pay is added whenever production was logged (the employer controls who has production entries); a pure piece-rate worker simply has a structure without basic, so their payslip = piecework + statutory.
- **Exclude `piecework` from the entitlement baseline** (`entitlement_of`, engine.py:459): the clawback/arrears machinery compares a stored payslip's `entitlement_of` (sums earnings) against a shadow recompute that does **not** call the PieceworkProvider. If piece pay were in the baseline, every later run would see `baseline − shadow = piece_pay > 0` and raise a **spurious clawback**. So `piecework` joins the excluded markers (`loan`/`arrears`/`carryforward`/`clawback`/`income_tax`/`*_ee`). Consequence (accepted, and the only consistent choice): piece pay never drives arrears or clawbacks on recompute — correct, since it's pay for actual units logged in that period, not an entitlement that can be back-dated.

## API (`/piecework`)
- Operations: `GET /operations` (`piecework.production.read`), `POST`/`PATCH /operations` (`piecework.operation.manage`) — effective-dated, code immutable on edit (keyed by value in production + payroll).
- Production: `GET /production` (read; filter by employee/date), `POST /production` (manage; manual entry with a generated source_key), `DELETE /production/{id}` (manage; correct a mistake).

## FE
- **Operations** screen (HR/Payroll settings area): catalog of operations + rates (effective-dated add/edit).
- **Production** screen: log production (employee × operation × qty × date), list/filter, delete a bad row.
- The payslip already shows the piecework earning line (no payslip-UI change needed).

## Security / boundaries
- Piecework owns operations + production; payroll consumes only the `PieceworkProvider` contract (no cross-module table access). Tenant-schema tables, `piecework_` prefix. `source_key` unique → idempotent ingest. Permissions gate read vs manage. Piece pay is salary-sensitive only in aggregate on the payslip (already permissioned); operations/production are not salary PII.

## Non-goals (follow-ups)
- Contractors / non-employee payees + payables (separate slice). A real production module (this is the ingest *seam* only). Bundle/lot tracking, operation sequencing/routing, per-worker rate overrides, quality/rejects deductions, min-wage top-up for piece workers (phase 6 benefits/floor interaction — note: the existing min-wage floor already applies to the computed net, so a piece worker below floor is topped up by that mechanism).

## Review focus
1. `piece_pay` = Σ quantity × operation rate **effective at work_date** (not period end); unknown/inactive operation handled; empty → 0.
2. Payroll: piece pay appears as a taxable earning in gross + net; **payroll unchanged when piecework module is disabled** (provider absent) or no production logged.
3. Idempotent ingest: duplicate `source_key` doesn't double-count.
4. Operation `code` immutable on edit; effective-dated rate change resolves correctly by date.
5. Tenant isolation; permission gating (read vs manage, operation.manage vs production.manage).

## Tasks
1. **Contract + module skeleton + Operation catalog**: `PieceworkProvider` contract; module (manifest, apps, `Operation` model + migration, commands/queries, API). Tests: operation CRUD, effective-dated rate, code immutable.
2. **Production log + PieceworkProvider**: `ProductionEntry` model + manual-entry command (source_key, idempotent) + queries/API; `providers.py` registers `PieceworkProvider` computing piece_pay (rate-at-work_date). Tests: piece_pay sum, effective rate, idempotent, empty.
3. **Payroll consumption**: seed `piecework` earning marker; engine injects piece pay (via `extra_earnings`, taxable) when the provider is present; **add `"piecework"` to `entitlement_of`'s exclusion tuple** (engine.py:459) to prevent spurious clawbacks. Tests: piece earning on payslip + in net + taxable; payslip unchanged without the module/production; **a second run on a paid piece-pay period raises no clawback** (the exclusion).
4. **FE**: Operations + Production screens; nav. Tests: list/add operation, log production.
