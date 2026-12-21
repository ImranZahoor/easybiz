# Payroll Slice 1 — Engine Core (headless) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `payroll` module and a headless calculation engine that turns effective-dated pay setup + period inputs into an immutable, self-explaining payslip, proven by a Decimal-exact golden-payslip test.

**Architecture:** New tenant module `easybiz/modules/payroll` (requires `hr`, consumes `EmployeeProvider`). Effective-dated pay-setup models → a pure safe-formula evaluator → a `compute_payslip` engine that resolves config, evaluates components in dependency order, prorates, and persists `Payslip`/`PayslipLine`. No screens/API, no tax/loans/arrears/run-lifecycle.

**Tech Stack:** Django 6.1 + django-tenants (real PostgreSQL per-schema), module manifests, capability interfaces, Python `Decimal`.

**Spec:** `docs/superpowers/specs/2026-12-20-payroll-slice1-engine-core-design.md` (read it; the design's "Builder-check resolutions" section is binding).

## Global Constraints
- House style: imports at module top **including inside migration RunPython**; **no underscore prefix on new helper functions**; enums (StrEnum + choices) not string literals; terse one-line docstrings, minimal inline comments; reads in `queries.py` (CQRS).
- Money is `DecimalField(max_digits=19, decimal_places=4)`, **never float**. Quantize to 4dp **only** when a line's `limits.rounding` applies and at final persist; intermediates keep full Decimal precision.
- Tenant-schema tables, `payroll_` table prefix (app_label), **cross-module refs by UUID only** (employee, work-calendar). Consume `EmployeeProvider` via `capabilities.get(EmployeeProvider)` → `provider.get(employee_id) -> EmployeeInfo` (`hire_date`, `termination_date`, `status`, `grade`, `worker_type`, `work_province`).
- **Salary/amounts never appear in events, logs, or error messages.** (Encryption-at-rest deferred to the app-wide PII slice — do NOT encrypt here.)
- Resolution date `as_of = max(period_start, hire_date)`; effective row = order by `effective_from` desc, first with `effective_from <= as_of` and (`effective_to` null or `>= as_of`); last-wins on overlap.
- Proration divisors slice-1: `calendar_days` (period length in days), `fixed_26`, `fixed_30` only. Formula precedence: component-code → input-code → pay-constant → employee-attribute. Division by zero → `FormulaError`.
- Backend tests on real PostgreSQL (no sqlite/mocks). Security-review the branch before PR (salary data).

## Review Focus
- **Mid-period joiner/leaver proration:** `days_in_service` within the window (hire after period_start, or termination before period_end) must be correct, and `as_of` must let a joiner resolve. (Task 3/4 tests.)
- **Missing effective component for `as_of`:** skipped with a recorded reason, never a crash. (Task 3.)
- **Cycle introduced by `config_override`/employee `overrides`** (not present at component save): engine topo-sort raises `FormulaError` at compute. (Task 3.)
- **Division by zero / unknown name / disallowed node in a formula:** `FormulaError`, not a 500/NaN. (Task 2.)
- **Decimal exactness:** percent/formula intermediates (e.g. `1/3`) are not prematurely quantized; 4dp only at rounding/persist. (Task 3/4 golden.)

---

## Task 1: Module scaffold — manifest, enums, models, migration, discovery

**Files:**
- Create: `easybiz/modules/payroll/__init__.py`, `apps.py`, `manifest.json`, `enums.py`, `models.py`, `migrations/__init__.py`, `migrations/0001_initial.py`
- Modify: `config/settings.py` (add `easybiz.modules.payroll` to the `EASYBIZ_MODULES` default)
- Test: `tests/test_payroll_module.py`

**Interfaces:**
- Produces: the `payroll` module (enable-able), and models `PayComponent`, `SalaryStructure`, `StructureComponent`, `PayGroup`, `EmployeeSalary`, `PayrollInput`, `Payslip`, `PayslipLine` with the fields + enums from the design. Enums in `enums.py`: `ComponentKind`, `ComponentMethod`, `PayFrequency`, `ProrationMethod`, `SalaryBasis`, `PayslipStatus`.

- [ ] Step 1: Failing test — `tests/test_payroll_module.py`: `provision(slug=..., modules=("hr","payroll"))` succeeds and a `PayComponent` + `PayGroup` can be created and read inside `tenant_context` (tables exist). Assert `payroll` is in the enabled module ids.
- [ ] Step 2: Run → FAIL (module not found / no tables).
- [ ] Step 3: Create the manifest (`id:"payroll"`, `manifest_version:2`, `requires:[{"module":"hr","range":"^0.1"}]`, `consumes:[{"contract":"EmployeeProvider","range":"*"}]`, no menu/permissions), `apps.py` (label `payroll`, name the package), `enums.py`, `models.py` (all 8 models, Decimal(19,4) money, unique constraints per design: `PayComponent unique(code, effective_from)`, `Payslip unique(employee_id, pay_group, period_start)`, `PayrollInput unique(source_key)`), `migrations/0001_initial.py`, and add `payroll` to `EASYBIZ_MODULES`.
- [ ] Step 4: Run → PASS. Also `uv run manage.py makemigrations --check` clean.
- [ ] Step 5: Commit `feat: payroll module scaffold + pay-setup models`

## Task 2: Safe formula language

**Files:**
- Create: `easybiz/modules/payroll/formula.py`
- Test: `tests/test_payroll_formula.py`

**Interfaces:**
- Produces: `class FormulaError(DomainError)`; `evaluate(expr: str, namespace: dict) -> Decimal` (ast-whitelist: numeric/const, `Name`, `BinOp +-*/`, `UnaryOp +-`, calls to `min|max|round`; all Decimal); `variables(expr: str) -> set[str]` (referenced `Name`s); `topological_order(deps: dict[str, set[str]]) -> list[str]` (raises `FormulaError` on a cycle). Pure Python, no DB.

- [ ] Step 1: Failing tests — arithmetic incl. precedence/parens returns exact `Decimal`; `min/max/round` work; an unknown name, a disallowed node (e.g. attribute/call to a non-whitelisted fn), and division by zero each raise `FormulaError`; `variables("a + b*2")=={"a","b"}`; `topological_order` orders deps and raises on a cycle.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `formula.py` with an `ast.NodeVisitor`/recursive evaluator over a Decimal namespace and the cycle-safe topological sort.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: payroll safe formula evaluator + topological order`

## Task 3: Engine — component validation, resolution, compute_payslip

**Files:**
- Create: `easybiz/modules/payroll/engine.py`, `easybiz/modules/payroll/commands.py`
- Test: `tests/test_payroll_engine.py`

**Interfaces:**
- Consumes: Task 1 models, Task 2 `evaluate`/`variables`/`topological_order`, `EmployeeProvider.get`.
- Produces: `commands.validate_component(spec) -> None` (raise `FormulaError` if `code` equals a reserved name, or if the formula/`percent.of` deps form a cycle across components); `engine.compute_payslip(employee_id: UUID, pay_group, period_start: date, period_end: date) -> Payslip` — resolves effective salary→structure→components at `as_of`, builds the variable namespace (component amounts, inputs by code, pay-constants `divisor_days`/`hours_per_day`, employee attrs incl. `days_in_service`), evaluates components in dependency order by method (`fixed|percent|formula|quantity_rate|entered`) applying `limits`, prorates `prorated` components by `days_in_service/divisor_days`, sums gross/deductions/net, and persists `Payslip` + ordered `PayslipLine`s (each with `component_version_id`, `inputs`, `formula`, `formula_result`, `resolved_config`) in one `select_for_update` transaction, replacing any existing payslip for the key.

- [ ] Step 1: Failing tests — one per method (`fixed`, `percent` of basic, `formula`, `quantity_rate` on an input, `entered`); a mid-period **joiner** prorates on `fixed_26` and resolves via `as_of`; a component with no effective version for `as_of` is skipped (payslip still computes, reason recorded); an `overrides`-introduced cycle raises `FormulaError` at compute; `limits.min/max/rounding` applied; recompute replaces the row (one payslip per key); `validate_component` rejects a reserved-name code and a cyclic formula.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `commands.validate_component` and `engine.compute_payslip` (+ resolution/proration helpers, non-underscore names). Keep salary/amounts out of any log/exception message.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: payroll compute_payslip engine + component validation`

## Task 4: Golden-payslip harness + shipped golden

**Files:**
- Create: `tests/test_payroll_golden.py` (harness helper + the golden case)

**Interfaces:**
- Consumes: Task 3 `compute_payslip`.
- Produces: a helper that builds a configured tenant from a fixture dict (components, structure, pay group, employee salary, inputs) and asserts the computed `Payslip` lines + totals equal expected, **Decimal-exact**.

- [ ] Step 1: Failing test — the shipped golden: Staff structure with `basic` (fixed), `house_rent` (percent of basic), `transport` (fixed), `overtime` (**formula** `basic/divisor_days/hours_per_day*ot_hours*ot_multiplier`) on an `ot_hours` input, for a **mid-period joiner** on a `fixed_26` pay group. Assert each line's amount + `gross/total_deductions/net` to exact Decimals (builder computes + pins the numbers), and assert each line carries its `inputs`/`formula_result`/`resolved_config`/`component_version_id`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Author the harness helper + fixture; compute and pin the expected Decimals.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `test: golden payslip (joiner, percent + formula overtime, fixed_26)`

---

## Self-review
- **Spec coverage:** module+models+discovery (T1); formula language incl. cycle sort (T2); resolution + all 5 component methods + proration + limits + immutable self-explaining persistence + component validation (T3); golden harness + shipped case (T4). Tax/loans/arrears/min-wage/run-lifecycle/screens/encryption are spec non-goals — absent by design.
- **Type consistency:** `compute_payslip(employee_id, pay_group, period_start, period_end) -> Payslip` consumed by T4; `evaluate`/`variables`/`topological_order` (T2) consumed by T3; enums (T1) used throughout; `EmployeeProvider.get` matches `contracts.py`.
- **Review Focus → tests:** joiner/leaver proration (T3 + T4), missing effective component (T3), override cycle at compute (T3), formula div-by-zero/unknown/bad-node (T2), Decimal exactness (T4 golden). All pinned.
- **Proportion:** signatures + test intents, not transcribed bodies. OK.
