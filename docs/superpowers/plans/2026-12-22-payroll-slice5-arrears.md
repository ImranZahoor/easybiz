# Payroll Slice 5 — Arrears / Back-dated Pay — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native). Steps use `- [ ]`.

**Goal:** Shadow-recompute each paid period's entitlement under current config, pay the positive difference as one "Arrears" earning line, reconciled + settled at mark-paid.

**Spec:** `docs/superpowers/specs/2026-12-22-payroll-slice5-arrears-design.md` (§4 binding, §6 shape, §8 resolutions).

## Global Constraints
Money = Decimal NUMERIC(19,4), pay-group rounding, no float; no salary/PII in events/logs/errors. The shadow recompute never writes storage. CQRS; `PayrollError`; house style (imports at top incl. migrations, no underscore-prefixed new helpers, enums not literals, DRY seed). Backend tests on real PostgreSQL, serial, **real pytest exit code** (`pytest …; EXIT=$?`). Branch `payroll-arrears` off main; native TDD; no co-author/emoji; user merges.

## Review Focus
- Arrears diffs **entitlement** (earnings − mandatory deductions, excluding loan + arrears lines), never net. → Tasks 1 & 4.
- A paid period is never clobbered/locked by the shadow (shadow calls the pure calc, not `compute_payslip`). → Task 1.
- Settlement: paid arrears aren't re-paid next run; a further back-dated change pays only the increment; a rejected run never settles. → Task 5.
- Overlapping unpaid runs don't double-pay (mark-paid re-diffs + reconciles, like loans). → Task 5.
- Existing payroll behavior unchanged by the `build_result` extraction. → Task 1 (full payroll regression).
- Pre-deploy back-dated changes don't surface as surprise arrears (migration backfills settled_entitlement). → Task 2.

---

## Task 1: Engine refactor — pure `build_result` + `shadow_entitlement` + `entitlement_of`
**Files:** Modify `payroll/engine.py`. Test: `tests/test_payroll_shadow.py`.
**Produces:** `build_result(computed, order, factor, pay_group, active_loans, as_of) -> (lines, gross, deductions, net)` (the current persist-block arithmetic: proration, rounding, net floor, loan lines only when `active_loans`, totals — returns in-memory dicts, no writes); `compute_payslip` keeps the lock/delete/create/save shell calling it. `shadow_entitlement(employee_id, pay_group, period_start, period_end) -> Decimal` = pure prefix + `build_result(active_loans=[])`.net, no persist. `entitlement_of(payslip) -> Decimal` = Σ stored lines excluding loan + arrears (earnings +, mandatory deductions −).
- [ ] Failing tests: (a) `compute_payslip` still produces identical payslips (rely on the existing payroll suite as the oracle — run it in Step 4); (b) `shadow_entitlement` of a period returns earnings−mandatory with **no** loan line even if the employee has an active loan, and **does not** create/alter any Payslip row; (c) a back-dated EmployeeSalary raise makes `shadow_entitlement` of the old period return the raised figure.
- [ ] Run → fail. Implement the extraction (behavior-preserving). Keep arrears OUT of `build_result`.
- [ ] Step 4: run `tests/test_payroll_shadow.py` **and** `tests/test_payroll_engine.py tests/test_payroll_golden.py tests/test_payroll_lop.py tests/test_payroll_loan_engine.py` (regression oracle) → all pass.
- [ ] Commit `refactor(payroll): extract pure build_result + shadow_entitlement/entitlement_of`.

## Task 2: `Payslip.settled_entitlement` + migration (+ backfill)
**Files:** Modify `payroll/models.py`; Create `payroll/migrations/0008_arrears_settled.py` (field) + a backfill `RunPython`. Test: `tests/test_payroll_runmodel.py` (extend).
**Produces:** `Payslip.settled_entitlement = DecimalField(**MONEY, null=True, blank=True)`. Migration backfills `settled_entitlement = engine.entitlement_of(payslip)` for every PAID payslip (import at top).
- [ ] Failing test: field persists; a paid payslip created pre-backfill has settled_entitlement set to its entitlement after the migration (assert via a fresh provision — backfill runs in migration). Simpler: unit-test `entitlement_of` returns earnings−mandatory excluding loan/arrears for a payslip with mixed lines.
- [ ] Run → fail. Add field; `makemigrations` → rename `0008_arrears_settled.py`, add the backfill `RunPython`; `--check` clean.
- [ ] Commit `feat(payroll): Payslip.settled_entitlement + backfill (migration 0008)`.

## Task 3: Seed arrears marker + reserve code
**Files:** Modify `payroll/seed.py`, `payroll/commands.py` (RESERVED_NAMES); Create `payroll/migrations/0009_seed_arrears.py`. Test: `tests/test_payroll_seed.py` (extend).
**Produces:** `_ARREARS_MARKER` (earning, fixed `{"amount":"0"}`, shown) seeded when-empty; `RESERVED_NAMES += {"arrears"}`; migration calls `seed_defaults()`.
- [ ] Failing test: after provision, an `arrears` earning component exists (count 1), idempotent. Run → fail. Implement. Commit `feat(payroll): seed arrears marker component`.

## Task 4: Arrears at compute
**Files:** Modify `payroll/engine.py` (compute_payslip). Test: `tests/test_payroll_arrears.py`.
**Produces:** after the base result, before persist: enumerate the employee's PAID payslips with `period_start < this` within 12 months; per source `delta = max(shadow_entitlement(source) − coalesce(source.settled_entitlement, entitlement_of(source)), 0)`; if Σ>0 append one `arrears` earning line (marker via `effective("arrears", as_of)`, `resolved_config={"arrears":[{source_payslip_id, period_start, baseline, shadow, delta}]}`) and recompute gross/net from lines.
- [ ] Failing tests: paid Oct @50k, back-dated raise to 60k, compute Nov → Nov payslip has an `arrears` earning line == 10k, net up by 10k; no back-dated change → no arrears line; a source already at settled_entitlement==shadow → no arrears.
- [ ] Run → fail. Implement. Commit `feat(payroll): arrears earning line from shadow entitlement diff`.

## Task 5: Settle + reconcile at mark-paid
**Files:** Modify `payroll/commands.py` (mark_paid / a `settle_arrears(slip)` helper). Test: `tests/test_payroll_arrears_lifecycle.py`.
**Produces:** in mark_paid per slip (alongside recover_loans): for the `arrears` line, re-diff each source under `select_for_update`; shrink the line to Σ still-owed + fix gross/net; set each `source.settled_entitlement = shadow_entitlement(source)`. Run totals re-aggregated (already done).
- [ ] Failing tests: full lifecycle (back-dated raise → run arrears paid → source.settled_entitlement updated → next run no arrears); a further raise later pays only the increment; two draft runs both bake arrears → first paid settles, second reconciles to 0; a rejected run leaves settled_entitlement untouched (next run still owes).
- [ ] Run → fail. Implement. Commit `feat(payroll): settle + reconcile arrears at mark-paid`.

## Task 6: Demo
**Files:** Modify `payroll/management/commands/seed_payroll_demo.py`. Test: `tests/test_payroll_demo_seed.py` (extend; component count +1).
**Produces:** mark-paid an October run for a demo employee, then a back-dated raise effective in October, so the Nov draft run shows an Arrears line.
- [ ] Failing test: a demo employee's Nov draft payslip has an `arrears` line > 0. Run → fail. Implement. Commit `feat(payroll): demo back-dated raise → arrears line`.

## Task 7: Regression + review + PR
- [ ] Full payroll + hr-leave + module_system suite, **real exit code**, scan FAILED (ignore only the two known pre-existing). No client/openapi/FE change (arrears renders as an earning line — no new endpoint).
- [ ] Fresh Opus whole-branch review → fix Critical/Important with TDD → PR (user merges).
