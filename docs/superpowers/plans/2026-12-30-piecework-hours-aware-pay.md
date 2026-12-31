# Piecework hours-aware pay (make-up + OT premium) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pay piece-rate workers a minimum-wage make-up and an overtime premium, as tenant-editable formula pay components fed by engine-injected inputs, sourcing hours from attendance or a piecework-captured fallback.

**Architecture:** Piecework gains a daily `WorkedHours` log + two `PieceworkProvider` methods (contract → 1.1.0). Payroll adds a `minimum_wage(as_of)` read of the existing `minimum_wage` `StatutoryScheme`, resolves hours (attendance → piecework → skip), and injects `piece_pay / worked_hours / ot_hours / min_wage_period / min_wage_hourly / piece_hourly` into the formula namespace **in `prepare_calc`, before the component eval loop**. `piece_makeup` and `piece_ot_premium` are seeded editable FORMULA components. Both are excluded from the entitlement baseline in **both** `entitlement_of` and `build_result(for_entitlement=True)`.

**Tech Stack:** Django, django-tenants, Ninja, pytest; Bun/Vite/React/orval FE.

**Spec:** `docs/superpowers/specs/2026-12-30-piecework-hours-aware-pay-design.md`

## Global Constraints
- No cross-module imports: `piecework` must not import `payroll`; cross-module only via capability contracts + UUIDs. Payroll reads hours/piece via `WorkedTimeProvider`/`PieceworkProvider`.
- Headless engine: pay math lives in editable FORMULA `PayComponent`s; `engine.py` only injects inputs. No jurisdiction logic in Python.
- Effective-dated catalog rows; command/query segregation; single source of truth for seed data.
- House style: no module docstrings, terse one-line docstrings, minimal inline comments.
- Forms in right `SidePanel` (not Dialog); list screen's primary action in the `DataGrid` `actions` slot.
- Contract bump is additive → `1.1.0`; consumers request `range=">=1.1.0"`.
- Commits: no co-author/attribution/emoji lines. Backend tests `uv run pytest -p no:cacheprovider`; FE `bunx vitest run --no-file-parallelism`.

## Review Focus
- **Hours unavailable** (no attendance module AND no `WorkedHours`): make-up/OT are skipped with a logged warning and the payslip still computes — never a crash, never a silent zero treated as lawful. (Task 4)
- **Spurious clawback on recompute**: `piece_makeup`/`piece_ot_premium` are structure components, so they must be excluded from the entitlement baseline in BOTH `entitlement_of` and the `for_entitlement` earning sum in `build_result`; a second run on a paid period must raise zero clawbacks. (Task 4)
- **Division by zero**: `piece_hourly` when `worked_hours + ot_hours == 0` must not raise — guard to 0. (Task 4)
- **Minimum wage absent** (`minimum_wage(as_of)` is `None`, no `minimum_wage` scheme): make-up skipped, no crash. (Task 3/4)
- **Make-up never negative**: a high-output worker (`piece_pay > floor`) gets `piece_makeup == 0`, never a negative earning line. (Task 5)

---

### Task 1: Piecework WorkedHours model + provider methods (contract 1.1.0)

**Files:**
- Modify: `easybiz/core/contracts.py` (PieceworkProvider → add two methods, `__contract_version__ = "1.1.0"`)
- Modify: `easybiz/modules/piecework/models.py` (add `WorkedHours`)
- Modify: `easybiz/modules/piecework/queries.py` (`list_worked_hours`, `worked_hours`, `overtime_hours`)
- Modify: `easybiz/modules/piecework/commands.py` (`log_worked_hours`, `delete_worked_hours`)
- Modify: `easybiz/modules/piecework/providers.py` (impl the two methods, `register(..., version="1.1.0")`)
- Modify: `easybiz/modules/piecework/manifest.json` (`provides` PieceworkProvider → `1.1.0`)
- Create: `easybiz/modules/piecework/migrations/0002_worked_hours.py`
- Test: `tests/test_piecework.py` (extend)

**Interfaces:**
- Produces: `WorkedHours(employee_id: UUID, work_date: date, hours: Decimal, overtime_hours: Decimal=0, source_key: str unique)`; `queries.worked_hours(employee_id, start, end) -> Decimal`; `queries.overtime_hours(...) -> Decimal`; `commands.log_worked_hours(employee_id, work_date, hours, overtime_hours=0, *, actor_id, source_key=None) -> WorkedHours`; `commands.delete_worked_hours(id, *, actor_id)`. PieceworkProvider methods `worked_hours`/`overtime_hours` delegate to queries.

- [ ] **Step 1: Write failing tests** in `tests/test_piecework.py`: `test_worked_hours_sums_over_window` (log two days, assert `worked_hours`/`overtime_hours` sums; employee + date filter), `test_log_worked_hours_idempotent` (same `source_key` ⇒ same row, one row).
- [ ] **Step 2: Run, verify they fail** (`WorkedHours`/`log_worked_hours` undefined).
- [ ] **Step 3: Implement** the model (`db_table="piecework_worked_hours"`, `hours`/`overtime_hours` = `DecimalField(max_digits=7, decimal_places=2, default=0)`, `employee_id`/`work_date` indexed, `source_key` unique), the queries (sum over `work_date` in `[start,end]`), the commands (idempotent via `source_key`, `try/except IntegrityError` → existing row, mirror `log_production`), the provider methods, bump the contract/register/manifest versions, and the migration.
- [ ] **Step 4: Run tests, verify pass**; also run `tests/test_piecework.py tests/test_piecework_api.py` to confirm no regression.
- [ ] **Step 5: Commit** `feat(piecework): WorkedHours daily log + provider hours methods (contract 1.1.0)`.

### Task 2: WorkedHours API

**Files:**
- Modify: `easybiz/modules/piecework/types.py` (`WorkedHoursIn` with optional `source_key`, `WorkedHoursOut`)
- Modify: `easybiz/modules/piecework/api.py` (GET/POST/DELETE `/worked-hours`)
- Test: `tests/test_piecework_api.py` (extend)

**Interfaces:**
- Consumes: Task 1 commands/queries.
- Produces: `GET /piecework/worked-hours` (`piecework.production.read`, filter `employee_id`), `POST /piecework/worked-hours` (`piecework.production.manage`), `DELETE /piecework/worked-hours/{id}` (`piecework.production.manage`).

- [ ] **Step 1: Write failing tests**: `test_worked_hours_api` (POST 201 + GET lists + idempotent replay via `source_key` returns same id, one row), `test_worked_hours_delete_and_404`, `test_worked_hours_read_perm_required` (no-role → 403). Mirror the production API tests.
- [ ] **Step 2: Run, verify fail** (routes 404/undefined).
- [ ] **Step 3: Implement** types + three routes (mirror the production routes, forward `source_key`).
- [ ] **Step 4: Run tests, verify pass.**
- [ ] **Step 5: Commit** `feat(piecework): worked-hours API (idempotent, permissioned)`.

### Task 3: payroll `minimum_wage(as_of)` + manifest consume declaration

**Files:**
- Modify: `easybiz/modules/payroll/queries.py` (add `minimum_wage(as_of) -> Decimal | None`)
- Modify: `easybiz/modules/payroll/manifest.json` (declare `consumes` PieceworkProvider `>=1.1.0` optional, if not already present)
- Test: `tests/test_payroll_statutory_tax.py` or a new `tests/test_payroll_minimum_wage.py`

**Interfaces:**
- Produces: `minimum_wage(as_of: date) -> Decimal | None` = `base_amount` of the effective `StatutoryScheme`(s) with `base == StatutoryBase.MINIMUM_WAGE`; `max` if several; `None` if none. Use the same effective-dating the engine uses for schemes (builder: confirm the field; mirror existing selection).

- [ ] **Step 1: Write failing tests** in `tests/test_payroll_minimum_wage.py`: seed a tenant (hr+payroll), assert `minimum_wage(date)` returns the EOBI-seeded `40000`; add a later effective-dated `minimum_wage` scheme at a higher amount and assert the as-of resolution picks the right one; a tenant/period with no `minimum_wage` scheme returns `None`.
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement** `minimum_wage(as_of)`; add the manifest consume entry.
- [ ] **Step 4: Run tests, verify pass.**
- [ ] **Step 5: Commit** `feat(payroll): minimum_wage(as_of) reads the statutory minimum-wage scheme`.

### Task 4: Engine — inject piece/hours/min-wage inputs in `prepare_calc`; entitlement exclusion in both paths

**Files:**
- Modify: `easybiz/modules/payroll/engine.py`
- Test: `tests/test_payroll_piecework.py` (extend)

**Interfaces:**
- Consumes: `PieceworkProvider` (`range=">=1.1.0"`), `WorkedTimeProvider` (existing), `payroll.queries.minimum_wage`.
- Produces: namespace names `piece_pay`, `worked_hours`, `ot_hours`, `min_wage_period`, `min_wage_hourly`, `piece_hourly` available to FORMULA components. Shared `EXCLUDED_FROM_ENTITLEMENT` set used by `entitlement_of` and `build_result(for_entitlement=True)`.

- [ ] **Step 1: Write failing tests** in `tests/test_payroll_piecework.py`:
  - `test_namespace_has_piece_and_hours_inputs`: with piecework + WorkedHours (no attendance), a FORMULA component `max(0, min_wage_hourly*worked_hours - piece_pay)` in the structure computes a positive make-up.
  - `test_makeup_and_ot_excluded_from_entitlement_no_clawback`: pay a period with `piece_makeup`/`piece_ot_premium` lines, mark paid, recompute next period → `ClawbackObligation.objects.count() == 0`.
  - `test_hours_resolution_prefers_attendance` and `test_no_hours_skips_makeup_without_crash` (no attendance, no WorkedHours ⇒ `worked_hours==0`, make-up line absent/zero, payslip computes).
  - `test_piece_hourly_zero_hours_no_crash`.
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement**: move the `PieceworkProvider` read + add `WorkedTimeProvider`/`minimum_wage` reads into `prepare_calc` before the eval loop; inject the six names (hours resolution: attendance `worked_hours`/`approved_overtime_hours` when present and >0, else piecework `worked_hours`/`overtime_hours`, else 0 + `logger.warning`). Guard `piece_hourly` division. Keep emitting the `piecework` earning line in `compute_payslip` from the same `piece_pay`. Define `EXCLUDED_FROM_ENTITLEMENT = {"piecework","piece_makeup","piece_ot_premium", ...existing loan/arrears/carryforward/clawback/income_tax/*_ee}` and apply in `entitlement_of` and the `for_entitlement` earning sum in `build_result`.
- [ ] **Step 4: Run** `tests/test_payroll_piecework.py tests/test_payroll_demo_seed.py tests/test_payroll_run_lifecycle.py tests/test_payroll_golden.py` — new pass, existing stay green.
- [ ] **Step 5: Commit** `feat(payroll): inject piece/hours/min-wage into formula namespace; exclude period-actuals from entitlement`.

### Task 5: Seed make-up + OT premium components, demo wiring, data migration

**Files:**
- Modify: `easybiz/modules/payroll/seed.py` (add `piece_makeup`, `piece_ot_premium` FORMULA earning components; taxable, not prorated)
- Modify: `easybiz/modules/payroll/management/commands/seed_payroll_demo.py` (demo piece-worker structure incl. the two + `piecework`; seed demo `WorkedHours`)
- Create: `easybiz/modules/payroll/migrations/0022_seed_piece_floor_components.py` (RunPython → `seed_defaults` for existing tenants)
- Test: `tests/test_payroll_piecework.py` (full make-up/OT math), `tests/test_payroll_demo_seed.py` (component count)

**Interfaces:**
- Consumes: Task 4 namespace inputs.
- Produces: components `piece_makeup = max(0, min_wage_hourly * worked_hours - piece_pay)` and `piece_ot_premium = max(piece_hourly, min_wage_hourly) * (2 - 1) * ot_hours` (multiplier literal `2`, editable).

- [ ] **Step 1: Write failing tests**: `test_makeup_pays_shortfall` (low output + hours ⇒ make-up = floor − piece, in gross/net, taxable), `test_high_output_no_makeup` (`piece_pay > floor` ⇒ make-up 0), `test_ot_premium_paid_for_approved_ot`, `test_payslip_unchanged_without_piecework_module` (already exists — keep green). Update `EXPECTED_COMPONENTS` in `test_payroll_demo_seed.py`.
- [ ] **Step 2: Run, verify fail.**
- [ ] **Step 3: Implement** seed entries, demo structure + demo `WorkedHours`, data migration.
- [ ] **Step 4: Run** `tests/test_payroll_piecework.py tests/test_payroll_demo_seed.py` + full `tests/` piecework/payroll set.
- [ ] **Step 5: Commit** `feat(payroll): seed editable piece make-up + OT-premium components (PK default)`.

### Task 6: Frontend — Worked hours screen + client regen

**Files:**
- Regenerate: `frontend/packages/api-client/**` (orval; WorkedHours types + hooks)
- Create: `frontend/apps/shell/src/routes/piecework/WorkedHours.tsx`, `WorkedHours.test.tsx`
- Modify: `frontend/apps/shell/src/routes/piecework/pieceworkAdmin.ts` (hooks), `frontend/apps/shell/src/app/routes.tsx` (route), `frontend/apps/shell/src/app/menuToNav.ts` (`/piecework/worked-hours` ROUTE_META under Payroll)
- Test: `WorkedHours.test.tsx`

**Interfaces:**
- Consumes: Task 2 API via regenerated hooks.
- Produces: `/piecework/worked-hours` screen (worker × date × hours/OT; SidePanel form, DataGrid toolbar action, idempotency `source_key` per open like Production).

- [ ] **Step 1:** Restart backend (picks up the new route), run `refresh-schema` + `generate` in `packages/api-client`; confirm WorkedHours types/hooks generated and the diff is scoped.
- [ ] **Step 2: Write failing test** `WorkedHours.test.tsx` (mirror `Production.test.tsx`): fills the form, submits, asserts payload carries `hours` and a `ui:` `source_key`.
- [ ] **Step 3: Implement** `pieceworkAdmin` hooks, `WorkedHours.tsx` (clone Production: employee/date/hours/overtime inputs, `source_key` per open), route + ROUTE_META (order ~275, under Payroll).
- [ ] **Step 4:** `bun run --filter '@easybiz/shell' typecheck` clean; `bunx vitest run apps/shell/src/routes/piecework` green.
- [ ] **Step 5: Commit** `feat(piecework): Worked hours screen (idempotent capture)`.

## Final
After Task 6: full backend regression (`uv run pytest -p no:cacheprovider tests/test_piecework*.py tests/test_payroll*.py`) + FE piecework suite green, then a fresh-eyes whole-branch review, fix Critical/Important, open the PR (do not merge).
