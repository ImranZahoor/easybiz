# Ad-hoc report builder — design (reporting slice 5)

## Intent
A bounded, self-serve report builder over a single registered dataset: choose columns, filter, and optionally group-by + aggregate — run live, export CSV, and **save the configuration as a named, re-runnable report**. Cross-dataset joins are deferred to a focused follow-up (owner decision).

## Approach — a Python post-processing layer over `run_dataset`
Datasets already return `(columns, list[dict])` in-memory, permission-checked and tenant-scoped. The builder operates on that output; **all data access flows through `run_dataset`**, so the dataset's permission + tenant isolation + param validation are reused unchanged.

- **Builder spec**: `{dataset, columns: [name], filters: {field: value}, date_from, date_to, group_by: name|None, aggregations: [{column, fn}]}` where `fn ∈ {sum, avg, count}`.
- **`run_builder(spec, *, perms) -> (columns, rows)`** (`core/reporting/builder.py`):
  1. `run_dataset(spec.dataset, {filters,date_from,date_to}, perms=perms)` — enforces perm/params (403/404/422).
  2. **Validate the spec** against the dataset: `columns ⊆ dataset columns`; `group_by ∈ dataset columns`; each aggregation `column ∈ dataset columns` and `sum/avg` only on **number**-typed columns (else 422); at least one column selected.
  3. **Project / aggregate** (pure Python over the dict rows):
     - No `group_by`: output = the selected columns in dataset order; rows projected to those keys.
     - With `group_by`: output = `[group_by, "count"]` + one column per aggregation (labelled e.g. "Sum of Net"); one row per distinct group value — `count` = rows in group, `sum/avg` parse the number column (`Decimal`) and total/average, formatted like the dataset. Deterministic order (by group value).
- **Saved reports**: `SavedReport(id, name, dataset_key, spec: JSON, created_by, created_at)` — tenant-schema table (`report_saved_report`). A stored builder spec, tenant-shared.
  - `run_saved_report(id, *, perms)` loads the spec → `run_builder`. Access control is **entirely via the dataset permission re-checked at run time** — a saved report can never expose data to someone who lacks the underlying dataset's read permission.

## API (core, `/reporting`)
- `POST /reporting/builder/run` (auth; dataset perm enforced inside) — body = spec → `{columns, rows}`.
- `POST /reporting/builder/export` — spec → CSV (formula-safe, like dataset export).
- `GET /reporting/saved-reports` (auth) — saved reports whose dataset the caller can read.
- `POST /reporting/saved-reports` (auth; must be able to read the spec's dataset) — create (validates the spec by running the builder once).
- `PATCH /reporting/saved-reports/{id}` / `DELETE` (auth; dataset-readable) — rename/update spec / remove.
- `POST /reporting/saved-reports/{id}/run` + `/export` — run/export a saved report (re-enforces the dataset perm).

No new permission: create/edit/delete a saved report requires the spec's **dataset read permission** (you can only build/save over data you can read); running re-checks it. Saved reports are tenant-shared.

## FE
Extend the **Reports** screen with a **Build** section: pick a dataset → checkboxes for its columns → optional status filter + date range → optional **Group by** (a column) + **aggregations** (pick number columns + fn) → **Run** (preview table) · **Download CSV** · **Save as…** (name). A **Saved reports** list (run / download / delete). Reuses the existing preview table + `downloadFile`.

## Security / robustness
- Every builder/saved run funnels through `run_dataset` → dataset permission (403), tenant isolation, param validation (bad date 422, unknown filter 422). Spec validated (unknown column / non-number aggregation / unknown fn → 422) before aggregation. CSV formula-guarded + quoted. Aggregation over the capped dataset rows (`MAX_ROWS`) — bounded. Saved-report run re-checks the live dataset perm (a later-revoked perm blocks an old saved report).

## Non-goals
- Cross-dataset **joins** (follow-up). Multiple group-by columns, HAVING, computed/derived columns, charts. Per-user private saved reports (tenant-shared for v1). Scheduling.

## Review focus
1. `run_builder` enforces the dataset permission (403) via `run_dataset`; unknown dataset 404; bad date/filter 422.
2. Spec validation: unknown column, `group_by` not a column, `sum/avg` on a non-number column, unknown `fn` → 422; empty columns → 422.
3. Aggregation correctness: group counts + sums/avgs computed on parsed numbers (not string concat); group ordering deterministic; no-group projection keeps dataset column order.
4. Saved report: create validates the spec; run/export re-enforce the dataset perm (a caller lacking it gets 403 even on a saved report); list filtered to dataset-readable; tenant isolation.
5. CSV formula-safe + quoted for builder + saved exports.

## Tasks
1. **Builder engine** (`core/reporting/builder.py`): `run_builder(spec, perms)` — validate + project/aggregate over `run_dataset`. Tests: projection, group+sum/avg/count, validation 422s, perm 403.
2. **Saved reports**: model + migration; `create/list/update/delete/run_saved_report`. Tests: create validates spec, run re-enforces perm, list dataset-filtered, tenant isolation.
3. **API**: builder run/export + saved-reports CRUD + run/export. Tests: 200/403/404/422 + CSV.
4. **FE**: Build section + Saved reports list in the Reports screen. Tests: build columns/group, run preview, save, run a saved report.
