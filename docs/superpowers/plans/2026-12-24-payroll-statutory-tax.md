# Payroll statutory & income-tax engine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deduct Pakistani salaried income tax (cumulative year-to-date, admin-editable effective-dated slabs) plus per-company EOBI and Provident Fund, on the existing payroll engine.

**Architecture:** New effective-dated rule data (`TaxRuleSet`/`TaxSlab`, `StatutoryScheme`); a statutory step in the engine computes income tax then EOBI/PF employee deductions as mandatory non-deferrable lines on the fully-assembled earning set (incl. overtime + arrears), with the loan/deferral/min-net-floor block running after it and the shadow/entitlement path never running statutory. YTD is read from this tax year's paid payslips — no separate accumulator.

**Tech Stack:** Django 6.1 + django-ninja + django-tenants, PostgreSQL; Decimal money; Bun+Vite+React18+TS frontend (orval hooks, DataGrid/SidePanel design system).

**Spec:** `docs/superpowers/specs/2026-12-24-payroll-statutory-tax-design.md`

## Global Constraints

- Money is `Decimal`, model fields `max_digits=19, decimal_places=4`; never float.
- Salary/pay values never in events, logs, or error messages.
- Enums via the module's `_Choices`, never string literals in domain code; CQRS (reads in `queries.py`, writes in `commands.py`).
- Tables prefixed `payroll_`, tenant schema, cross-module refs by UUID only (no cross-module FK/import).
- House style: no module docstrings, terse one-line docstrings, minimal inline comments, no underscore-prefixed new helper funcs, imports at module top including migration RunPython.
- Backend tests on real PostgreSQL (no sqlite/mocks).
- Every seeded statutory value carries `note` containing "provisional" and schemes seed `enabled=False`. Seed migrations are schema-version-safe (`apps.get_model`, pass models into shared seed helpers).
- Forms = SidePanel; list primary action in DataGrid `actions` slot.
- Provisional seed defaults: EOBI employee 1% / employer 5% of minimum wage PKR 37,000; PF employee 8.33% / employer 8.33% on basic. Tax year PK = 2025-07-01…2026-06-30, surcharge 9% over 10,000,000, rounding step 1.

## Review Focus

- **No / multiple active rule set:** zero or >1 active `TaxRuleSet` whose window covers `period_end` → no income-tax line, surfaced in the run, never a crash or silent zero mistaken for "tax = 0". (Task 2 tests both; Task 5 asserts no line.)
- **Non-monthly pay group:** a weekly/fortnightly/semi-monthly pay group → tax skipped with a surfaced note, not mis-projected. (Task 3.)
- **Arrears taxed once:** the shadow/entitlement path excludes the statutory step, and an arrears earning paid this period is taxed via this period's YTD exactly once — not again through the prior-period entitlement diff. (Task 5.)
- **Statutory base with no basic:** `base=basic` on a gross-basis employee with no `basic` line → amount 0 + "unconfigured" surfaced, never charged on gross. (Task 4.)
- **Surcharge + slab boundary:** projected annual exactly at a slab lower bound and exactly at the surcharge threshold compute on the correct side. (Task 2.)

---

## Task 1: Rule-data models + enums + migration

**Files:**
- Modify: `easybiz/modules/payroll/enums.py`, `easybiz/modules/payroll/models.py`
- Create: `easybiz/modules/payroll/migrations/00NN_statutory_tax.py`
- Test: `tests/test_payroll_tax_schema.py`

**Interfaces:**
- Produces: `TaxMethod` (`cumulative_averaging`/`flat`/`annualized`), `StatutoryBase` (`minimum_wage`/`basic`/`gross`/`taxable`/`fixed`). `TaxRuleSet(country, tax_year_start, tax_year_end, method, periods_per_year, surcharge_rate, surcharge_threshold, rounding, active, note)` unique `(country, tax_year_start)`; `TaxSlab(rule_set FK related_name="slabs", lower, base_tax, rate, order)`; `StatutoryScheme(code, name, enabled, base, base_amount, employee_rate, employer_rate, employee_ceiling, employer_ceiling, effective_from, effective_to, note)`. Decimal fields 19,4.

- [ ] Step 1: Write `tests/test_payroll_tax_schema.py` — create a `TaxRuleSet` + two `TaxSlab` rows + a `StatutoryScheme`; assert fields persist, `(country, tax_year_start)` uniqueness raises, `slabs` related manager returns rows ordered by `order`, Decimal precision preserved.
- [ ] Step 2: Run `pytest tests/test_payroll_tax_schema.py` → FAIL (models absent).
- [ ] Step 3: Add the two enums; add the three models; `makemigrations payroll` → the created migration file (rename to `00NN_statutory_tax.py`).
- [ ] Step 4: Run the test → PASS; run `tests/test_payroll_module.py`/`test_module_contract.py` to confirm module still loads.
- [ ] Step 5: Commit `feat(payroll): statutory tax rule-data models (TaxRuleSet/TaxSlab/StatutoryScheme)`.

## Task 2: Rule-set resolution + slab tax function

**Files:**
- Modify: `easybiz/modules/payroll/queries.py`, `easybiz/modules/payroll/formula.py` (or a new `tax.py` if formula.py is strictly the expression evaluator — builder's call; keep tax math in one module)
- Test: `tests/test_payroll_tax_slabs.py`

**Interfaces:**
- Consumes: Task 1 models.
- Produces: `queries.active_tax_rule_set(period_end: date) -> TaxRuleSet | None` (the single `active=True` set whose `[tax_year_start, tax_year_end]` contains `period_end`; returns None for zero matches; raises/flags a clear error object captured by the caller for >1 — builder returns None and the caller surfaces "ambiguous"); `slab_tax(annual: Decimal, rule_set) -> Decimal` (walk slabs → `base_tax + rate × (annual − lower)` for the containing band; add `annual × surcharge_rate` when `annual > surcharge_threshold`; `ROUND` to `rounding`).

- [ ] Step 1: Write `tests/test_payroll_tax_slabs.py` with the seeded-style PK TY2026 slabs — assert `slab_tax` at: 600,000 → 0; 1,200,000 → 6,000 (boundary); 2,200,000 → 116,000; 5,000,000 → 616,000 + 35%×900,000; a value just over 10,000,000 includes the 9% surcharge and one just under does not; `active_tax_rule_set` returns the set for an in-window date and None for an out-of-window date and None (+ flagged) when two active sets overlap.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `active_tax_rule_set` and `slab_tax`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat(payroll): tax slab function + effective-dated rule-set resolution`.

## Task 3: Cumulative-YTD income-tax calculation

**Files:**
- Modify: the tax module from Task 2, `easybiz/modules/payroll/queries.py`
- Test: `tests/test_payroll_tax_cumulative.py`

**Interfaces:**
- Consumes: Tasks 1–2; `Payslip`/`PayslipLine` (paid payslips in a tax year), `PayGroup.frequency`.
- Produces: `queries.ytd_taxable(employee_id, pay_group_id, rule_set, before_period_end) -> (Decimal, int)` → (Σ taxable earning lines on this pay group's PAID payslips within the tax-year window, count of those payslips); `income_tax_for(employee_id, pay_group, rule_set, period_end, this_period_taxable: Decimal) -> Decimal` implementing: `n = paid_count + 1`; guard `pay_group.frequency == MONTHLY` else return `None` (skip + caller surfaces note); `projected = (ytd + this_period_taxable)/n × periods_per_year`; `annual = slab_tax(projected)`; `this = round(max(annual × n/periods_per_year − ytd_tax_paid, 0), rounding)` where `ytd_tax_paid = Σ income_tax lines on those paid payslips.

- [ ] Step 1: Write `tests/test_payroll_tax_cumulative.py` — (a) a single monthly period at a known salary → expected monthly tax = annual/12; (b) a mid-year raise: month with higher pay recomputes so YTD-to-date tax minus already-paid self-corrects (assert the catch-up amount); (c) a non-monthly pay group → returns None (skip); (d) no prior payslips (joiner) → n=1 projection. Use a seeded TY2026 rule set.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `ytd_taxable` + `income_tax_for`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat(payroll): cumulative year-to-date income-tax calculation`.

## Task 4: EOBI / PF statutory calculation

**Files:**
- Modify: the tax module, `easybiz/modules/payroll/queries.py`
- Test: `tests/test_payroll_statutory_schemes.py`

**Interfaces:**
- Consumes: Task 1 `StatutoryScheme`; the resolved earning lines + `salary` for a period.
- Produces: `queries.active_schemes(period_end) -> list[StatutoryScheme]` (enabled + effective); `scheme_amounts(scheme, *, basic, gross, taxable) -> (Decimal employee, Decimal employer)` resolving `base_value` per `StatutoryBase` (minimum_wage/fixed→`base_amount`; basic→passed basic, 0 if None; gross/taxable→passed totals), applying `min(base_value, ceiling or base_value) × rate`, rounded.

- [ ] Step 1: Write `tests/test_payroll_statutory_schemes.py` — EOBI fixed-base: employee 1%/employer 5% of 37,000; PF basic-base with a ceiling that clips; a disabled scheme excluded from `active_schemes`; `base=basic` with basic=None → (0,0); employee_ceiling respected.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `active_schemes` + `scheme_amounts`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat(payroll): EOBI/PF statutory contribution calculation`.

## Task 5: Engine integration — statutory step + restructure (highest risk)

**Files:**
- Modify: `easybiz/modules/payroll/engine.py`
- Test: `tests/test_payroll_tax_engine.py` (new) + regression: `test_payroll_arrears*`, `test_payroll_clawback_engine`, `test_payroll_floor*`, `test_payroll_loan_engine`, `test_payroll_lop`, `test_payroll_golden`, `test_payroll_attendance_wiring`

**Interfaces:**
- Consumes: Tasks 2–4 (`active_tax_rule_set`, `income_tax_for`, `active_schemes`, `scheme_amounts`).
- Produces: income-tax + `eobi_ee`/`pf_ee` **deduction** lines and `eobi_er`/`pf_er` **employer_contribution** lines on real payslips; a surfaced note when tax is skipped (no/ambiguous rule set, or non-monthly). `build_result`/`compute_payslip` restructured so: earnings assembled first incl. overtime **and arrears**; statutory step next (mandatory, non-deferrable, bypasses floor + `max_deduction_pct`); loan/deferral/min-net-floor block last, sized against net after statutory. `shadow_entitlement`/`entitlement_of` runs the pre-statutory path only (no tax, no statutory employee deductions).

- [ ] Step 1: Mark `overtime` and `arrears` marker components `taxable=True` in their seed (the Task 6 seed owns final values; here update the engine's marker definitions/fixtures used by tests). Write `tests/test_payroll_tax_engine.py`: (a) a taxed monthly payslip has an `income_tax` deduction line of the expected amount and `eobi_ee`/`pf_ee` + `eobi_er`/`pf_er` lines; (b) **arrears taxed once** — a back-dated raise produces an `arrears` earning this period and the income-tax line reflects taxable incl. arrears, while re-running an earlier paid period's `entitlement_of` is unchanged by tax (shadow excludes statutory); (c) statutory bypasses `min_net` (net may fall below floor) while loans still defer; (d) no active rule set → no income-tax line + run note; (e) employer-contribution lines excluded from net.
- [ ] Step 2: Run the new test → FAIL.
- [ ] Step 3: Restructure the engine per Interfaces; implement the statutory step.
- [ ] Step 4: Run the new test → PASS; then run every regression suite listed above → all PASS (arrears/clawback/floor/loan/lop/golden/attendance-wiring unchanged).
- [ ] Step 5: Commit `feat(payroll): statutory step in engine (tax + EOBI/PF), arrears taxed once`.

## Task 6: Seeding — markers, PK TY2026 rule set, EOBI/PF schemes, demo

**Files:**
- Modify: `easybiz/modules/payroll/seed.py` (or the module's seed-defaults helper), demo command `seed_payroll_demo`
- Create: migration `00NN_seed_statutory.py`
- Test: `tests/test_payroll_tax_seed.py`

**Interfaces:**
- Consumes: Tasks 1, 5 (marker codes).
- Produces: idempotent seed of marker components `income_tax` (deduction), `eobi_ee`/`pf_ee` (deduction), `eobi_er`/`pf_er` (employer_contribution), overtime/arrears flagged taxable; PK TY2026 `TaxRuleSet` + six slabs (0/1/11/23/30/35% bands, bases 0/0/6,000/116,000/346,000/616,000), surcharge 9%/10,000,000; `StatutoryScheme` EOBI (fixed 37,000, 1%/5%, enabled=False) + PF (basic, 8.33%/8.33%, enabled=False); all `note` contains "provisional". `seed_payroll_demo` enables the schemes and produces a taxed demo payslip. Seed helper takes `apps.get_model` params so the migration is schema-version-safe.

- [ ] Step 1: Write `tests/test_payroll_tax_seed.py` — after seeding: the five marker components exist with correct kinds; PK TY2026 rule set + 6 slabs present with the exact bases/rates; EOBI + PF schemes present, `enabled=False`, note contains "provisional".
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement the seed + migration (reuse one seed helper for both, per the single-source-of-truth rule); flag overtime/arrears taxable in the same seed.
- [ ] Step 4: Run → PASS; run `test_payroll_demo_seed` to confirm demo still seeds.
- [ ] Step 5: Commit `feat(payroll): seed PK TY2026 tax slabs + EOBI/PF schemes (provisional)`.

## Task 7: Permissions + admin API

**Files:**
- Modify: `easybiz/modules/payroll/manifest.json`, `easybiz/modules/payroll/api.py`, `easybiz/modules/payroll/types.py`, `easybiz/modules/payroll/commands.py`, `easybiz/modules/payroll/queries.py`
- Create: migration granting perms to `payroll_admin` (mirror existing grant migrations)
- Test: `tests/test_payroll_tax_api.py`

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: perms `payroll.tax.read`/`payroll.tax.manage` (manage ⊇ read) granted to `payroll_admin`; endpoints `GET /payroll/tax/rule-sets`(+`/{id}`), `POST/PUT /payroll/tax/rule-sets` (with slabs), `POST /payroll/tax/rule-sets/{id}/activate`, `GET/POST/PUT /payroll/statutory/schemes` — reads gated `payroll.tax.read`, writes `payroll.tax.manage`; commands `create_tax_rule_set`/`update_tax_rule_set`/`activate_tax_rule_set`/`set_statutory_scheme` (audited).

- [ ] Step 1: Write `tests/test_payroll_tax_api.py` — owner creates a rule set with slabs via POST and GETs it back; activate flips `active`; PUT a scheme toggles enabled/rates; a user without `payroll.tax.manage` gets 403 on write, a user without `payroll.tax.read` gets 403 on read.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Add perms to manifest + grant migration; implement types, commands, queries, endpoints (literal routes before any `{id}`).
- [ ] Step 4: Run → PASS; run `test_module_contract.py` (manifest/menu valid).
- [ ] Step 5: Commit `feat(payroll): tax + statutory admin API and permissions`.

## Task 8: Frontend — tax slabs + statutory schemes screens

**Files:**
- Create: `frontend/apps/shell/src/routes/payroll/TaxSlabs.tsx`, `StatutorySchemes.tsx`, a `.test.tsx`; wrappers in the payroll admin hooks file
- Modify: `frontend/apps/shell/src/app/routes.tsx`, `app/menuToNav.ts`, `payroll` manifest menu, regen `@easybiz/api-client`
- Test: one screen test (renders + gated)

**Interfaces:**
- Consumes: Task 7 endpoints (regenerated orval hooks).
- Produces: **Tax slabs** screen (`/payroll/tax`) — pick/create a tax year, DataGrid of slab rows editable via SidePanel, surcharge fields, activate; provisional banner. **Statutory schemes** screen (`/payroll/statutory`) — EOBI/PF cards with enable toggle + rate/base/ceiling. Menu + routes + ROUTE_META under the PAYROLL group.

- [ ] Step 1: `bun run --filter @easybiz/api-client refresh-schema` + `generate`; confirm the tax/statutory hooks exist.
- [ ] Step 2: Write the screen test (tax slabs grid renders rows; the manage action is hidden without `payroll.tax.manage`). Run → author.
- [ ] Step 3: Implement both screens + hook wrappers + routes/menu/ROUTE_META; reuse DataGrid/SidePanel/Field/Select; provisional banner via `Alert variant="warn"`.
- [ ] Step 4: `bun run typecheck` clean + `vitest run src/routes/payroll` green. Commit `feat(payroll): tax slabs + statutory schemes screens`.

---

## Self-review notes

- Spec coverage: models (T1), slab+resolution (T2), cumulative tax (T3), EOBI/PF (T4), engine restructure incl. arrears-once/floor-bypass/shadow-exclusion (T5), seeding provisional (T6), perms+API (T7), FE (T8). All spec sections mapped.
- Review-focus coverage: no/ambiguous rule set (T2+T5d), non-monthly skip (T3c), arrears-once + shadow exclusion (T5b), base-with-no-basic (T4), surcharge/boundary (T2 Step1). All five pinned to owning-task tests.
- Type consistency: `active_tax_rule_set`, `slab_tax`, `income_tax_for`, `ytd_taxable`, `active_schemes`, `scheme_amounts` named identically across T2–T5. Marker codes `income_tax`/`eobi_ee`/`eobi_er`/`pf_ee`/`pf_er` consistent T5/T6/T7.
- Proportion: plan carries decisions (signatures, seed values, engine ordering), not code bodies.
