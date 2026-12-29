# Standard reports — design (reporting slice 4)

## Intent
Parameterized, aggregated **standard reports** rendered as polished PDFs (+ CSV), built from existing HR/payroll data. Distinct from slice-3 **datasets** (raw permissioned row sources): a standard report runs its own aggregation (group-by/sums/period math the dataset executor deliberately doesn't do) and presents a multi-section document.

P&L / balance sheet are **out of scope** — they need a Finance/GL module that doesn't exist (accounting was deferred in the payroll program). This slice builds the four buildable from current data (owner-chosen): **Payroll register, Payroll cost by department, Headcount summary, Turnover & tenure.**

## Approach — a report *is* a parameterized document type (reuses slices 1+2)
- **Report registry** (`core/reporting/reports.py`): `Report(key, label, permission, params, build, default_template, sample_context)`.
  - `params`: declared accepted params (e.g. `["date_from","date_to"]`, or `[]` for a point-in-time report) — drives the UI + validation.
  - `build(params) -> {"context": dict, "columns": [Column], "rows": [dict]}`: the module-owned function that queries + aggregates in the tenant schema. `context` feeds the PDF template; `columns`+`rows` feed the CSV + the preview table.
- `register_report` **also registers a `DocumentType`** (same key) with the report's `default_template` + `sample_context` — so every report's layout is **tenant-customizable via the existing Document templates screen**, and PDF rendering reuses `render_pdf_document(key, context)` (override-or-default, autoescaped, resource-guarded) from slice 2.
- **Execution seam** `run_report(key, params, *, perms)`: resolve → enforce the report's `permission` (403) → validate params (unknown key 404, bad date 422) → `build(params)`. One funnel, same discipline as `run_dataset`.
- `render_report_pdf(key, params, perms) -> bytes` = `render_pdf_document(key, run_report(...).context)`.

## The four reports
- **payroll.register** (`payroll.payslip.read`) — params date_from/date_to on period_start. Rows = payslips (employee_no, name, gross, total_deductions, net); context adds column totals (sum gross/deductions/net) + the period. Payroll + `EmployeeProvider` for names.
- **payroll.cost_by_department** (`payroll.payslip.read`) — params date range. Group payslips by each employee's department (`EmployeeProvider.org_unit_id` → `core.org` unit name), sum gross/deductions/net per department + grand total.
- **hr.headcount** (`hr.employee.read`) — no params (current). Counts by department and by status (reuse `queries.headcount`), resolving dept/status labels.
- **hr.turnover_tenure** (`hr.report.read`) — params date range. Hires/terminations/net over the range (`queries.turnover`) + average tenure & buckets (`queries.tenure`).

## API (core, `/reporting/reports`)
- `GET /reporting/reports` (`core.settings.read`) — reports the caller may read (permission-filtered): key, label, params.
- `POST /reporting/reports/{key}/run` (auth; report permission enforced) — body = params → `{columns, rows, context}` for the preview.
- `POST /reporting/reports/{key}/pdf` — build + render → PDF download.
- `POST /reporting/reports/{key}/csv` — columns+rows → CSV (formula-safe, like the dataset export).

## FE
Extend the **Reports** screen: a Reports section alongside Datasets. Pick a report → set its params (date range as applicable) → Run (preview table + any totals) · Generate PDF · Download CSV.

## Security / robustness (carried)
- Every run enforces the report's own permission (403); names/data resolve in-tenant; no raw SQL (ORM aggregation only); dates validated (422); CSV formula-guarded; PDF via the resource-guarded renderer. Cross-module stays contract-only (payroll reads payroll + `EmployeeProvider` + `core.org`; hr reads hr).

## Non-goals
- No Finance reports (no GL). No ad-hoc builder (slice 5). No scheduled/emailed reports (later). Reports compute live (`strategy` promotion to materialized is the later per-report change behind the same seam).

## Review focus
1. `run_report` enforces permission (403), unknown key 404, bad date 422.
2. Aggregation correctness: register totals = sum of row nets/gross; cost-by-dept groups + grand total reconcile; headcount counts match; turnover hires/terms within range.
3. Tenant isolation; cross-module name/dept resolution stays in-tenant.
4. CSV formula-safe + quoted; PDF renders via override-or-default.
5. A report with no data → renders an empty-but-valid document/CSV (no crash, zero totals).

## Tasks
1. **Report framework** (`core/reporting/reports.py`): `Report` + registry (also registers DocumentType) + `run_report` + `render_report_pdf`. Tests: register→doc-type registered; run perm/404/422; empty build ok.
2. **Payroll reports** (register + cost_by_department) + templates, registered at app-ready. Tests: totals, grouping, tenant isolation, empty.
3. **HR reports** (headcount + turnover_tenure) + templates. Tests: counts, turnover range, tenure.
4. **API + FE**: report endpoints (run/pdf/csv) + Reports-screen reports section. Tests: endpoints 200/403/404/422 + CSV; FE lists + runs a report.
