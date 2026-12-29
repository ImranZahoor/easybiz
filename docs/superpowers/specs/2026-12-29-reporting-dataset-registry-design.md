# Reporting dataset registry — design (reporting slice 3)

## Intent
The **query-engine contract** of the reporting program: a way for modules to register named, permissioned **datasets** (a declared field set + a parameterized read query), and a single **execution seam** to run one with filters → typed rows. This is the backbone that standard reports (slice 4) compose and the bounded builder (slice 5) sits on. It is also the one place to make reporting reads replica-routable later (per the architecture overview).

## Approach (mirrors the document-type / notification-kind registries)
- **Registry** (`core/reporting/datasets.py`) — a process-global catalog of `Dataset`s, populated at app-`ready()` (each module registers its own). `register_dataset` / `get_dataset` / `list_datasets`.
- **`Dataset`** (frozen dataclass):
  - `key` (e.g. `hr.employees`), `label`, `permission` (the perm a caller needs to read it — reuses existing module perms, e.g. `hr.employee.read`).
  - `columns`: list of `Column(name, type, label)` where `type ∈ {string, number, date, boolean}` — the declared, selectable output shape (drives the builder UI + CSV headers + typed formatting).
  - `join_keys`: the columns other datasets can join on (e.g. `employee_id`) — **declared metadata now**; the executor does not perform cross-dataset joins in this slice (that lands with the builder/standard reports).
  - `filterable`: the subset of columns that may be filtered on, and `date_column`: the column a date-range applies to (optional).
  - `rows(params) -> list[dict]`: the module-owned callable that runs the actual query in the tenant schema and returns dicts keyed by column name. A dataset that is inherently aggregate (e.g. headcount-by-department) does its own grouping inside `rows`.
  - `strategy`: `"live"` for now (the overview's live→materialized→rollup ladder; promotion is a later, per-dataset change behind this same contract).
- **Execution seam** (`run_dataset(key, params, *, perms)`): the single funnel every reporting read goes through — resolves the dataset, enforces its `permission` against the caller's `perms` (raises on denial), normalizes/validates `params` against the declared `filterable`/`date_column`/`columns` (unknown filter field → error; a bad type → error), calls `rows(params)`, and returns `(columns, rows)`. **This is the function a read replica would later be routed through** — keeping it the sole entry point is the discipline the overview calls for.
  - `params`: `{ filters: {field: value}, date_from, date_to, limit }` — equality filters on `filterable` fields + an optional range on `date_column` + a capped `limit`. No raw SQL, no caller-chosen SQL expressions. (Column selection, grouping, and joins are builder/standard-report concerns layered on top later; the dataset returns its full declared row shape.)

## API (core, `/reporting/datasets`)
- `GET /reporting/datasets` (`core.settings.read`) — the datasets the caller may read (filtered by each dataset's `permission`): key, label, columns (name/type/label), filterable fields, date_column, join_keys. Powers the future builder + a report picker.
- `POST /reporting/datasets/{key}/run` (auth=authenticated; the dataset's own permission enforced inside) — body = params; returns `{columns, rows}` (rows capped at a max limit). 403 if the caller lacks the dataset's permission; 404 unknown key; 422 bad params.
- `POST /reporting/datasets/{key}/export` — same, returns a CSV download of the typed rows.

## Example datasets (registered now, to prove the contract + cross-module)
- **`hr.employees`** (perm `hr.employee.read`) — employee_no, name, status, designation, department, hire_date; filter by status/department; date range on hire_date. join_key `employee_id`.
- **`payroll.payslips`** (perm `payroll.payslip.read`) — employee_no, name, period_start/end, gross, total_deductions, net, status; filter by status; date range on period_start. join_key `employee_id`.

Each module registers its datasets in a `datasets.py` imported at app-`ready()` (payroll already has a ready hook; hr/attendance get one). No cross-module coupling — a dataset reads only its own module's data; `employee_id`/`employee_no`/name come from the module's own rows (payroll resolves names via its existing `EmployeeProvider` use, as it already does for exports).

## Security
- Every run enforces the dataset's declared `permission`; a caller without it gets 403 — reporting never widens access, it mirrors each module's own read perm.
- No raw SQL from callers; filters are equality on a declared allow-list of fields, values validated against the column type; `limit` capped. Tenant-schema isolation (queries run in the request tenant).
- CSV export: values are the typed row values (no formula injection concern — standard CSV of data the caller is already permitted to read; we quote per the csv module as the existing payroll exports do).

## Non-goals (later slices)
- Cross-dataset **joins** and **group-by/aggregation in the executor** — the builder (slice 5) and standard reports (slice 4) own composition; datasets only declare `join_keys` now and self-aggregate inside `rows` when inherently aggregate.
- The **builder UI** (slice 5) and **standard reports** (slice 4).
- **materialized/rollup** strategies + the **read replica** — deferred until profiling/consumers need them; the seam makes both drop-in.

## Review focus
1. `run_dataset` enforces the dataset permission (403 without; ok with); unknown key → 404; unknown filter field or bad-typed value → 422; `limit` capped.
2. Tenant isolation — a dataset run in tenant A returns only A's rows.
3. `GET /datasets` lists only datasets the caller may read (permission-filtered).
4. CSV export returns the declared columns as headers + typed rows; a `,`/`"`/newline in a value is correctly quoted.
5. Registry is idempotent at app-ready; registered datasets' `columns`/`filterable`/`date_column` are self-consistent (filterable ⊆ columns, date_column ∈ columns).

## Tasks
1. **Registry + `Dataset`/`Column` + `run_dataset` seam** (`core/reporting/datasets.py`) + errors. Tests: register/get/list; run enforces perm (403), unknown key (404), bad filter/param (422), limit cap; a self-consistency check helper.
2. **hr + payroll datasets**: register `hr.employees` and `payroll.payslips` at app-ready; each `rows(params)` with filters + date range. Tests: rows shape + filters + tenant isolation.
3. **API**: `GET /reporting/datasets`, `POST /{key}/run`, `POST /{key}/export` (CSV). Tests: list permission-filtering, run 200/403/404/422, CSV headers+quoting.
4. **Thin Reports screen** (chosen): a **Reports** entry under Company — list the datasets the user can read; pick one → optional status filter + date range → run → a table preview (declared columns, typed) + a **Download CSV** button. No column-pick / join / group-by UI (that's the slice-5 builder). Tests: lists datasets, runs one and renders rows, download hits the export endpoint.
