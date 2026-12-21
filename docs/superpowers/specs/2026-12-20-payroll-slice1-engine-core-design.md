# Payroll — Slice 1: Engine Core (headless) — design

**Status:** design, pending builder-check + approval. First buildable slice of the Payroll program (`docs/superpowers/specs/2026-12-19-payroll-program-overview.md`), adapting the user's 21-pg "Payroll module design" (Imran, 2026-12-17), pp. 1–11.

## Intent & why
Stand up the `payroll` module and prove its **calculation engine** on golden payslips **before any screens** — the doc's rule *"prove the engine with golden payslips before screens."* A company describes pay with components, groups them into structures, assigns structures to people; the engine resolves the effective configuration for a period and computes an itemised, self-explaining payslip. This slice is **headless** (models + engine + golden-payslip tests; no API, no screens) and deliberately **omits tax/statutory, loans/recoveries, arrears, minimum-wage, and the run lifecycle** — those are later slices (the tax slice is gated on the user's adviser/accountant-signed golden values, binding decision #3).

## Goals
- A `payroll` tenant module (manifest, app, migrations) that enables alongside `hr`.
- Effective-dated **pay setup** data: `PayComponent`, `SalaryStructure` (+ its components), `PayGroup`, `EmployeeSalary`, `PayrollInput`.
- A **safe formula language** (no `eval`) for component amounts, with circular-reference rejection at save.
- A pure **`compute_payslip(...)`** engine: resolve effective salary/structure/components → evaluate components in dependency order via their method → prorate → produce an immutable, itemised `Payslip` + `PayslipLine`s where **every line explains itself** (its inputs, formula, resolved value, and the rule version it used).
- A **golden-payslip test harness** (a configured fixture → a Decimal-exact expected payslip) with at least one shipped golden case.

## Non-goals (explicitly deferred to later slices)
- **Tax / statutory** (slab tables, income tax, EOBI) — the multi-country engine slice; needs adviser/accountant-signed goldens.
- **Loans/advances recoveries + deduction cap**, **back-dated arrears**, **minimum-wage top-up** — the doc's calc steps 5–8; later slices.
- **Payroll run lifecycle** (`draft→inputs locked→calculated→reviewed→approved→finalised→paid`), pre-approval checks, the batch worker, variance report, SoD-on-approve — the run slice. (Slice 1 computes a payslip for one employee + period standalone; `Payslip.run_id` is nullable here.)
- **Screens / REST API / permissions / menu** — a later screens slice. Slice 1 exposes only the Python engine + models.
- **Field-level salary encryption-at-rest + permissioned read + read-logging — DECIDED: deferred to a dedicated app-wide PII-at-rest slice** (user, 2026-12-20). `EmployeeSalary.amount` stays `NUMERIC(19,4)` in slice 1 (no read path exists to gate), and salary **must stay out of events, logs, and error messages**. The future PII slice encrypts salary *and* HR's already-plaintext `national_id`/`iban`/`account_number` together (app-layer Decimal over encrypted columns, or deterministic encryption), since encrypt-at-rest is a cross-cutting concern HR already needs. Accepted tradeoff: backups taken before that slice hold plaintext salary — consistent with the app's current posture (HR PII is already plaintext) and dev tenants carry no real salaries.

## Approaches considered
Slice sizing was the open choice (resolved with the user): **engine core first** (this doc) vs a full monthly compute including PK tax. Engine-core-first was chosen — smallest safe first win, proves the architecture + golden harness, and is not blocked on adviser-signed tax values. The module/model shape and the "dated data, inputs-separate-from-calculation, every-amount-explains-itself" rules are fixed by the user's design and the program decisions; they are not reopened here.

## The how

### Module
New tenant module `easybiz/modules/payroll` (mirrors `hr`/`timesheets`): `manifest.json` (`id:"payroll"`, `manifest_version:2`, `requires:[{"module":"hr","range":"^0.1"}]`, `consumes:[{"contract":"EmployeeProvider","range":"*"}]`; no menu/permissions yet — added with screens), `apps.py`, `models.py`, `engine.py`, `formula.py`, `commands.py`/`queries.py` as needed. Tenant-schema tables, `payroll_` table prefix (Django app_label), cross-module refs (employee, work-calendar) by **UUID only**. Enabled in tests via `provision(modules=("hr","payroll"))`.

### Models (effective-dated where the doc says "dated data")
All money columns are `DecimalField(max_digits=19, decimal_places=4)`.
- **PayComponent** — `code`, `name`, `kind` (enum: `earning|deduction|employer_contribution|benefit_in_kind|memo`), `method` (enum: `fixed|percent|formula|quantity_rate|entered`), `config` (JSON per method: `amount`; `percent` + `of` [component codes]; `formula` [string]; `rate` + `quantity_input` [input code]), flags (`taxable`, `counts_overtime`, `eobi`, `prorated`, `shown_on_payslip`), `frequency` (enum), `limits` (JSON: `min`,`max`,`rounding`,`eligibility`), `effective_from` (date), `effective_to` (date|null). Effective-dated: `unique(code, effective_from)`; the engine picks the version whose window covers the period. (Slab-table and balance-recovery methods are **not** in this slice's enum yet.)
- **SalaryStructure** — `code`, `name`, `effective_from`, `effective_to`; **StructureComponent** rows: `structure` FK, `component_code`, `order`, optional `config_override` (JSON). A reusable template (Staff/Worker/Management).
- **PayGroup** — `code`, `name`, `frequency` (enum: `monthly|semi_monthly|fortnightly|weekly|daily`), `proration` (enum: `calendar_days|working_days|fixed_26|fixed_30`), `work_calendar_id` (UUID|null → hr Calendar), `hours_per_day` (Decimal). (Cut-off/pay-date fields exist on the model but are unused until the run slice.)
- **EmployeeSalary** — `employee_id` (UUID), `effective_from`, `structure` FK (or null), `basis` (enum: `gross|basic`), `amount` (Decimal), `overrides` (JSON: per-component add/remove/change), `currency`, `reason`, `approved_by` (UUID|null). Effective-dated salary history; the engine uses the row effective on the period.
- **PayrollInput** — `employee_id` (UUID), `work_date` (date), `input_code`, `quantity` (Decimal), `source_key` (string, **unique** — a replayed input counts once), `period_start`/`period_end`. The uniform "every source produces the same record" input.
- **Payslip** — `employee_id` (UUID), `pay_group` FK, `period_start`, `period_end`, `run_id` (UUID|null, for the future run slice), `status` (enum: `computed` for now), `currency`, `gross`, `total_deductions`, `net` (Decimal), `computed_at`. `unique(employee_id, pay_group, period_start)` (the doc's "one regular payslip per employee per period"). Recompute in this slice replaces the row (immutability trigger arrives with "finalised" in the run slice).
- **PayslipLine** — `payslip` FK, `sequence`, `component_code`, `component_version_id` (UUID → the PayComponent row used = the **rule version**), `kind`, `method`, `amount` (Decimal), `prorated` (bool), `inputs` (JSON: the variable values the line consumed), `formula` (string|""), `formula_result` (Decimal|null), `shown_on_payslip` (bool). Every line **explains itself**.

### Salary / config resolution
Resolve most-specific-first per the doc (employee → structure → pay group → company). **Resolution date (`as_of`) = the later of `period_start` and the employee's `hire_date`** — so a mid-period joiner (whose `EmployeeSalary.effective_from`/hire is after `period_start`) still resolves (builder-check #1). For `EmployeeSalary`, `SalaryStructure`, and each `PayComponent` code, the effective row is: **order by `effective_from` desc, take the first with `effective_from <= as_of` and (`effective_to` is null or `>= as_of`)** (last-wins on any overlap; overlaps are not rejected at save). The `EmployeeSalary` gives the structure + overrides; the structure gives the component list; each `component_code` resolves to its effective `PayComponent`, with `StructureComponent.config_override` then the employee `overrides` applied. A code with no effective version for `as_of` → the component is skipped with a recorded reason (not a crash).

### Safe formula language (`payroll/formula.py`)
A tiny arithmetic evaluator over Python's `ast` — **never `eval`**. Allowed nodes: numeric/const literals, `Name` (looked up in the supplied namespace), `BinOp` (`+ - * /`), `UnaryOp` (`+ -`), parentheses, and a whitelist of calls (`min`, `max`, `round`). Any other node or an unknown name raises `FormulaError`. All arithmetic is in `Decimal`. `variables(formula)` returns the `Name`s referenced (used for dependency detection). Circular references are rejected **at component save**: build a directed graph over component codes (edges from a `percent.of` code and from formula `Name`s that are component codes) and reject a save that introduces a cycle.

### Engine (`payroll/engine.py`)
`compute_payslip(employee_id, pay_group, period_start, period_end) -> Payslip`:
1. Resolve the effective salary → structure → component set (above).
2. Load `PayrollInput`s for the employee in the period, keyed by `input_code` (quantities).
3. Build the variable namespace: employee attributes (via `EmployeeProvider`), input quantities, pay-group constants (`hours_per_day`, `divisor_days` from the proration method), and component amounts (filled as computed).
4. **Topologically order** components by dependency (percent/formula edges); compute each amount by its method — `fixed`→`config.amount`; `percent`→`config.percent/100 * sum(of-components)`; `formula`→evaluate over the namespace; `quantity_rate`→`config.rate * input[config.quantity_input]`; `entered`→the matching input amount. Apply `limits` (min/max then rounding).
5. **Prorate**: a `prorated` component is multiplied by `days_in_service_in_period / divisor_days` (divisor per the pay-group proration method). Days-in-service from hire/termination within the window.
6. Totals: `gross` = Σ earnings; `total_deductions` = Σ deductions; `net` = gross − deductions (no tax/loans this slice). Employer-contribution/benefit-in-kind/memo lines are recorded but don't move net.
7. Persist `Payslip` + ordered `PayslipLine`s (each with its `component_version_id`, `inputs`, `formula`, `formula_result`), replacing any existing payslip for (employee, pay_group, period_start). Return it. **No salary/amount is logged or put in an event.**

### Golden-payslip harness (tests)
A helper builds a configured tenant from a fixture dict (components, structure, pay group, salary, inputs) and asserts `compute_payslip(...)` yields the expected lines + totals, **Decimal-exact**. Ship at least one golden case: a Staff structure with `basic` (fixed), `house_rent` (percent of basic), `transport` (fixed), and `overtime` — a **`formula`** component `basic / divisor_days / hours_per_day * ot_hours * ot_multiplier` (the doc's canonical OT, p.5; `quantity_rate` holds only a *static* rate, so derived-from-salary OT must be a formula — builder-check #2), on an `ot_hours` input — computed for a **mid-period joiner** so proration is exercised with a **calendar-free divisor** (`fixed_26`; `working_days` is out of this slice — builder-check #7). The fixture + expected numbers live in the test (the rule-year golden-payslip discipline; statutory goldens come with the tax slice).

## Engineering rules applied (from the program overview)
Money is `Decimal NUMERIC(19,4)`, never float. Each payslip line stores its inputs + rule version (`component_version_id`) + formula result; old payslips are never recomputed for display. One payslip per employee per period (unique constraint). Cross-module refs by UUID. Salaries are kept out of events/logs/errors (encryption-at-rest deferred per non-goals, flagged). Security-review the slice before its PR (it touches salary data).

## Builder-check resolutions (binding)
- **#2/overtime vs proration divisor:** OT's hourly-rate derivation (`÷ divisor_days ÷ hours_per_day`) and the pay-group **proration** divisor are *different* uses of the same numbers — don't conflate. `quantity_rate.rate` is a static Decimal; a rate derived from salary uses a `formula` component.
- **#4/effective-dating:** the resolution rule above (order by `effective_from` desc, first covering `as_of`, last-wins on overlap) applies uniformly to `PayComponent`, `SalaryStructure`, `EmployeeSalary`.
- **#5/formula:** one flat namespace with fixed **precedence: component-code → input-code → pay-constant → employee-attribute**; at component save, **reject a `code` equal to any reserved name** (the pay-constants + the enumerated employee attrs) so the cycle graph is unambiguous. Cycle detection runs at save **and** the engine topo-sorts defensively, raising `FormulaError` at compute if `config_override`/`overrides` introduce a cycle. Division by zero → `FormulaError`. Intermediates carry full Decimal precision; **quantization to 4dp happens only when a line's `limits.rounding` is applied** (and at final persist).
- **#6/employee variables (enumerated, slice 1):** `days_in_service` (int), `grade`, `worker_type`, `work_province`, `status` (strings). **No numeric custom-field access** in slice 1 (would need a new `EmployeeProvider` method — deferred).
- **#7/proration enum (slice 1):** `calendar_days` (period length), `fixed_26`, `fixed_30` only. `working_days` is deferred until a `CalendarProvider` capability exists (payroll can't read hr's `Calendar` by UUID alone).
- **#8/payslip immutability:** `PayslipLine` also stores `resolved_config` (JSON: the `percent`/`of`/`rate`/`limits` actually used), so a line is fully self-contained even though `component_version_id` points at a mutable row. Recompute runs in **one transaction** (`select_for_update` on the payslip, delete+rebuild lines). `period_start`/`period_end` are caller-supplied and trusted to match the pay-group frequency (no `PayPeriod` entity until the run slice); `period_end` is not part of the unique key.
- **#9/discovery:** add `payroll` to `EASYBIZ_MODULES` default in `config/settings.py` so it's discovered outside explicit test `provision(...)`.

## What's left to the builder
- Exact enum value strings and the `limits.rounding` options.
- Whether `config_override`/`overrides` merge shallowly or deeply — shallow per-key is fine for v1.
- The precise fixture numbers for the shipped golden case (builder computes + pins them).
