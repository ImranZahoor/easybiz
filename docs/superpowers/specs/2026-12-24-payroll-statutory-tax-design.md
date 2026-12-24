# Payroll statutory & income-tax engine — design

**Status:** design, pending human approval. Part of the Payroll epic (phase 3, "compliance"). See the payroll program overview and the slice-1…8 engine already shipped.

## Intent & why

Payroll today computes gross, overtime, leave/LOP, loans, arrears, clawback, floors and carry-forward — but it does **not** deduct income tax or statutory contributions. This slice adds:

1. **Income tax** — Pakistan's salaried slabs, deducted monthly using the **cumulative year-to-date (FBR) method**, with the slab table **admin-editable and effective-dated per tax year** (add a year once; old payslips stay pinned to the year they ran under).
2. **Statutory schemes — EOBI and Provident Fund** — each toggled **per company** with its own rates, base and ceiling; both the employee deduction and the employer-paid contribution are recorded.

Why now: it is the last thing standing between the engine and a legally-usable Pakistani payroll. It is built country-agnostic so other countries are seed data, not new code.

### The correctness gate (binding constraint)

Statutory values are legal numbers I cannot verify. The slab figures seeded here come from a public blog (ict.edu.pk, TY2026) and are **provisional**. Before this runs real payroll the slab values, surcharge, and EOBI/PF rates/ceilings must be confirmed by the user's accountant, ideally via a few **signed golden payslips** the engine is made to reproduce exactly. This slice ships the *mechanism* and provisional seed data + hand-computed example tests clearly marked provisional; the signed golden payslips replace them when supplied.

## Goals

- Effective-dated, admin-editable tax rule sets (slabs + surcharge) keyed by country + tax year.
- Cumulative-YTD monthly income-tax deduction, self-correcting across raises/bonuses/arrears.
- Per-tenant EOBI and PF schemes (on/off, rates, base, ceiling), emitting employee deduction + employer-contribution lines.
- Tax + statutory employee contributions are **mandatory, non-deferrable** deductions, computed ahead of loans and the carry-forward chain, and exempt from the min-net floor (legal deductions cannot be deferred).
- Seed PK TY2026 + EOBI/PF templates (disabled per tenant until enabled), marked provisional.
- Admin API + FE to edit slabs per year and configure schemes.

## Non-goals / deferred

- Gratuity accrual and group insurance / provincial social security (ESSI) — the later **benefits** phase.
- Non-salaried / business tax regimes (only salaried slabs).
- Fine-grained statutory exemption caps (e.g. medical-allowance 10% exemption) beyond the per-component `taxable` flag — a follow-up once golden payslips show which caps matter.
- Tax certificates / FBR filing exports, challan generation — later.
- Accounting/GL posting of the employer contributions — payroll already emits a journal-summary export; a Finance module consumes it later.

## Anti-goals

- No separate per-employee YTD accumulator table — the immutable payslip lines are the single source of truth for YTD taxable pay and YTD tax; a second store would be a consistency hazard.
- No hard-coded Pakistan logic in the engine — PK is seed data; the calc reads rule data.
- Never recompute tax on an already-paid payslip; YTD reads prior paid payslips as-is.

## Approaches considered

**A — Configurable rule-data + an engine statutory step, YTD derived from payslips (chosen).** New effective-dated tables (`TaxRuleSet`/`TaxSlab`, `StatutoryScheme`); the engine gains a statutory step that reads this tax year's paid payslips for YTD, computes tax by the configured method, and emits the lines. Minimal new state, reuses the immutable-line ledger, folds into the existing non-deferrable-first ordering.

**B — Dedicated per-employee YTD tax ledger updated at mark_paid.** Rejected: duplicates what payslips already record and adds a second thing to keep consistent across reject/return/cancel/recompute — the same class of bug the loan/arrears reconciliation already has to guard; no upside here because YTD is cheap to read.

**C — External/pluggable tax micro-service.** Rejected: overkill; tax rules are data, not a service.

Chosen: **A**.

## Data model (new, tables `payroll_*`, tenant schema, UUID refs only)

- **`TaxRuleSet`** — `id`, `country` (char, e.g. "PK"), `tax_year_start` (date), `tax_year_end` (date), `method` (enum `TaxMethod`: `cumulative_averaging` [v1], `flat`, `annualized`), `periods_per_year` (int, default 12), `surcharge_rate` (Decimal, e.g. 0.09), `surcharge_threshold` (Decimal annual taxable, e.g. 10_000_000), `rounding` (Decimal step, default 1 = whole rupee), `active` (bool), `note` (free text, e.g. "provisional — unverified"). Unique on (country, tax_year_start). Effective-dated by tax-year window.
- **`TaxSlab`** — `id`, `rule_set` (FK TaxRuleSet, `related_name="slabs"`), `lower` (Decimal annual, inclusive floor), `base_tax` (Decimal fixed tax at `lower`), `rate` (Decimal marginal on excess over `lower`), `order` (int). No upper bound stored; each slab runs until the next slab's `lower`.
- **`StatutoryScheme`** — `id`, `code` (char: "eobi"/"pf"/… unique per effective window), `name`, `enabled` (bool, per tenant), `base` (enum `StatutoryBase`: `minimum_wage`, `basic`, `gross`, `taxable`, `fixed`), `base_amount` (Decimal, used when base=`fixed`/`minimum_wage`), `employee_rate` (Decimal), `employer_rate` (Decimal), `employee_ceiling` (Decimal null = none), `employer_ceiling` (Decimal null), `effective_from` (date), `effective_to` (date null), `note`. The effective row for a period governs; absence or `enabled=False` = scheme off.

Reused as-is: `ComponentKind.EMPLOYER_CONTRIBUTION`, `PayComponent.taxable`, `SalaryBasis`, the deferrable chain, `Payslip`/`PayslipLine`, `PayGroup.rounding/min_net/max_deduction_pct`, numbering, workflow run lifecycle.

Marker components (seeded, reserved codes, satisfy `PayslipLine.component_version_id`): `income_tax` (deduction), `eobi_ee`/`eobi_er`, `pf_ee`/`pf_er`. Employer lines use `kind=employer_contribution` (not in employee net; carried for cost-to-company + journal export).

## Scope of tax: monthly pay groups (v1)

Income tax is computed only for **monthly** pay groups in v1 (PK salaried payroll is monthly). `periods_per_year` on the rule set must equal the pay group's periods/year (12 for monthly); the builder validates this and **skips tax with a surfaced note** for any non-monthly pay group rather than mis-projecting. Weekly/fortnightly/semi-monthly tax is deferred (the arithmetic generalises via `periods_per_year`, but is not validated here).

## Rule-set resolution (settles builder-check #2)

There is **no per-employee country**. v1 selects the single `TaxRuleSet` with `active=True` whose `[tax_year_start, tax_year_end]` window contains the payslip's **`period_end`**. `country` is a descriptive label on the rule set (so a tenant can be re-pointed at a different country's seeded data), **not** resolved from the employee; multi-country-within-one-tenant is deferred. Zero or >1 matching active rule set ⇒ **no tax line**, surfaced in the run (never a silent zero, never a crash). This is a custom lookup (the window uses `tax_year_start/end`, not the generic `effective()` helper).

## Tax calculation (cumulative averaging, v1)

For the employee's current monthly period in tax year Y:

1. `taxable_ytd` = Σ taxable earning lines across the employee's **paid** payslips whose period falls in Y, **plus this period's taxable earnings including overtime and arrears** (see engine integration — the statutory step runs on the fully-assembled earning set). Taxable = `component.taxable AND kind=earning`; the seeded `overtime`, `arrears` and `basic`/standard earning markers are `taxable=True`, `lop` is a deduction (n/a). An allowance you flag non-taxable is excluded.
2. `n` = count of the employee's payslips in Y **for this pay group** up to and including this one (paid + current) — robust to a skipped month (counts actual payslips, not calendar months).
3. `projected_annual = taxable_ytd / n × periods_per_year`.
4. `annual_tax = slab_tax(projected_annual)` where `slab_tax` walks `TaxSlab` rows: for the band containing the amount, `base_tax + rate × (amount − lower)`. If `projected_annual > surcharge_threshold`, `annual_tax += annual_tax × surcharge_rate`.
5. `tax_to_date = annual_tax × n / periods_per_year`.
6. `tax_already = Σ income_tax lines in the employee's paid payslips in Y (this pay group)`.
7. `this_period_tax = round(max(tax_to_date − tax_already, 0), rule.rounding)`.

Notes: this is the projected-averaging form of the FBR method; **the exact arithmetic (projection basis, rounding points, treatment of one-off bonuses) is validated against the accountant's golden payslips** and may be adjusted there — the `method` enum lets alternative arithmetic ship as a sibling without touching callers. Mid-year joiners: `n` counts their actual payslips; averaging self-corrects.

## EOBI / PF calculation

For each enabled scheme effective in the period (settles builder-check #4):
- `base_value` resolves by `base`: `minimum_wage`/`fixed` → `base_amount`; `basic` → the resolved `basic` component line for the period if one exists, else `salary.amount` when the pay group's `SalaryBasis` is `basic` (if basis is `gross` and no `basic` line exists, `base_value=0` and the scheme is surfaced as unconfigured, not silently charged on gross); `gross` → the period's total earning lines; `taxable` → the period's taxable earning lines.
- `employee_amount = round(min(base_value, employee_ceiling or base_value) × employee_rate, rounding)` → `*_ee` **deduction** line.
- `employer_amount` = same with employer rate/ceiling → `*_er` **employer_contribution** line (not in net).

## Engine integration (settles builder-check #1 — the load-bearing one)

Today `compute_payslip` does: `prepare_calc` → `build_result` (earnings, non-deferrable deductions, then the **loan + deferral + min-net-floor** block) → **then appends arrears** (an earning) after `build_result` returns. That order is the problem: tax must see arrears in this period's taxable base, and the loan/floor block must size itself against net **after** tax. Resolved flow — a `compute_payslip` restructure:

1. Assemble **all earnings first**: base/allowances + overtime + **arrears** (move the arrears earning into the earnings-assembly pass, before any deduction block). Overtime and arrears markers are `taxable=True`.
2. **Statutory step** on that finished earning set: income tax (cumulative YTD) then EOBI/PF employee deductions — **mandatory, non-deferrable** lines that reduce net directly; they never enter the deferral set.
3. **Then** the existing loan + deferral + min-net-floor block, sizing the deferrable set against the net **after** statutory deductions.

This restructure (arrears into the earnings pass; deferral/floor block after the statutory step; shadow path untouched by statutory) is the main engine work and the riskiest part — the plan sequences it as its own task gated by the arrears/clawback/floor regression suites.
- **Min-net floor:** statutory/tax lines are mandatory and bypass the floor; the floor continues to govern only the deferrable set (loans, carry-forward, clawback). Document that statutory deductions can push net below `min_net` (legally they must).
- **`max_deduction_pct` cap:** statutory/tax are excluded from the cap (legal deductions aren't subject to the employer's affordability cap); the cap governs the deferrable set as today.
- **Entitlement baseline / shadow path (arrears + clawback):** `shadow_entitlement`/`entitlement_of` is a read-only earnings − mandatory-deductions calc that **must not run the statutory step at all** — income tax and statutory employee contributions are **excluded from entitlement** (as loan/arrears/carryforward/clawback already are). Rationale: tax recomputes cumulatively each period and self-corrects; the arrears earning paid this period flows into this period's taxable YTD and is taxed there, so taxing it again via the prior-period entitlement diff would double-count. Arrears stays **pre-tax**, taxed once when paid. The builder keeps the shadow path on the pre-statutory earning/deduction set so this holds by construction.
- Employer-contribution lines never affect net, entitlement, floor or cap; they are cost/reporting only.

## Seeding (provisional)

A seed (command + migration, schema-version-safe via `apps.get_model`) creates: PK TY2026 `TaxRuleSet` (Jul 1 2025–Jun 30 2026, cumulative_averaging, surcharge 9% over 10,000,000, rounding 1) + the six slabs from the blog; `income_tax`/`eobi_*`/`pf_*` marker components; EOBI + PF `StatutoryScheme` templates with PK default rates **and `enabled=False`** (a tenant turns them on). Every seeded rule carries `note` = "provisional — verify against accountant golden payslips". `seed_payroll_demo` enables the schemes + shows a taxed payslip.

## Permissions / roles

- `payroll.tax.read` (view rule sets/slabs/schemes), `payroll.tax.manage` (create/edit/activate). Granted to `payroll_admin`. (Tax figures are not salary PII; no special gating beyond manage.)

## API (ninja, CQRS)

- Tax: `GET /payroll/tax/rule-sets`, `GET /payroll/tax/rule-sets/{id}`, `POST /payroll/tax/rule-sets` (+ slabs), `PUT /payroll/tax/rule-sets/{id}`, `POST .../activate`; slab edits within the rule set. Gated `payroll.tax.manage` (read endpoints `payroll.tax.read`).
- Statutory: `GET/POST/PUT /payroll/statutory/schemes` (toggle, rates, base, ceiling). Gated `payroll.tax.manage`.
- Reads return current-year rule set + schemes for the setup UI.

## Frontend

- **Tax slabs** screen: pick/create a tax year, edit its slab rows (lower/base/rate) + surcharge, activate; a provisional banner until marked verified. SidePanel editors; DataGrid for slab rows.
- **Statutory schemes** screen: EOBI/PF cards with enable toggle + rate/base/ceiling fields.
- Payslip view already renders lines; income-tax + EOBI/PF (employee) show as deductions, employer lines in a cost/employer section.
- Menu + routes + ROUTE_META under the PAYROLL group; orval client regenerated.

## What's left to the builder

- Exact Django field types/precision follow the existing payroll models (Decimal `max_digits=19, decimal_places=4`).
- Topological placement of the statutory step inside `build_result` relative to the existing loan/floor block — follow the current structure; statutory before the loan/deferral block.
- Idempotent marker-component seeding mirrors the existing `lop`/`loan`/`arrears` markers.
- Test shape mirrors existing golden-payslip + slice tests; include **hand-computed provisional** tax examples (single mid-year raise → next month self-corrects; surcharge case; EOBI cap; PF on basic) and the no-rule-set-⇒-no-tax case, all on real PostgreSQL.

## Calls I made from the builder-check (check these while reading)

- **#1 engine flow:** arrears moves into the earnings pass; a new statutory step (tax + EOBI/PF employee) runs on the full earning set as mandatory non-deferrable lines; the loan/deferral/min-net-floor block runs after it; the shadow/entitlement path never runs the statutory step. Arrears is taxed once, when paid.
- **#2 rule-set resolution:** single active `TaxRuleSet` per tenant selected by the window containing `period_end`; `country` is a label, not read from the employee; multi-country-per-tenant deferred.
- **#3 scope:** monthly pay groups only in v1; non-monthly skips tax with a surfaced note.
- **#4 statutory base:** `basic` → resolved `basic` line else `salary.amount` when basis=basic (0 + "unconfigured" if only gross exists); `gross`/`taxable` → the period's all/taxable earnings.
- Taxable base = per-component `taxable` flag (standard earnings + overtime + arrears taxable by default; allowances you mark exempt); finer statutory exemption caps deferred.
- EOBI/PF seeded **disabled** with **provisional** PK defaults filled in, every seeded rule tagged "provisional — verify against accountant golden payslips".

## Confirmed with the human (approved 2026-12-24)

1. **Provisional EOBI/PF defaults** (disabled until enabled, every value editable): EOBI employee 1% / employer 5% of a seeded minimum wage **PKR 37,000/month**; Provident Fund employee 8.33% / employer 8.33% on basic. Exact percentages don't matter for v1 since they're admin-editable; these are testing defaults, all tagged provisional.
2. **Monthly-only tax for v1** — confirmed; non-monthly cadences deferred.

Design **approved**; next step is the implementation plan.
