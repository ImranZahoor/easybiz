# Reporting — architecture overview (program)

## Intent
A central reporting capability: standard documents (payslip, P&L, balance sheet, invoices), plus a bounded dynamic report builder, with tenant-configurable templates and multiple output formats (PDF, Excel/CSV, HTML). Designed so the parts that get slow as data grows can be tuned — or later swapped for a faster engine — without rewriting callers.

## The decisive split: two concerns, not one
Reporting is **two** services with different solutions. Conflating them is the trap.

1. **Renderer** — `(data, tenant template, format) → PDF/Excel/HTML`. Formatting only. Shared across payslip, invoice, statements. **Tenant-configurable templates live here**, mirroring the notifications email-template pattern (Django Template language, per-tenant DB override + code default).
2. **Query/data engine** — *fetches and combines* the data the renderer formats. This is where "slow as data grows" and "combine multiple sources" live. It's about data access + aggregation, not formatting.

## Scope decisions (agreed with the owner)
- **Flexibility = parameterized + a bounded builder.** Standard reports are code-defined + tenant-templated. "Dynamic" = pick from predefined joinable **datasets**, choose columns/filters/groupings/date-range. No raw user SQL (safe, tenant-isolated, tunable). Not a full BI platform.
- **Data model = module-owned datasets with a per-dataset execution strategy, promoted by measurement** (not a day-one central read model, not reaching into other modules' tables):
  - **Datasets as the contract.** Each module **registers named report datasets** — a parameterized, permissioned read query in its own schema (e.g. HR → `employees`, `leave_balances`; payroll → `payslips`, `pay_run_summary`; attendance → `attendance_summary`), declaring columns/types, **UUID join keys** (e.g. `employee_id`), and the permission to read it. Reporting composes datasets; it never touches another module's tables (same discipline as consuming `WorkedTimeProvider`).
  - **Per-dataset strategy**, chosen by evidence: `live` (a view/query, always current — the default) → `materialized` (a materialized view refreshed on a cadence, for heavy cross-source analytics) → `rollup` (a small incrementally-maintained aggregate table, for hot dashboards). Reports/the builder read "the dataset" and don't care which. **Start everything `live`; promote only what profiling proves slow.** The only thing ever duplicated is *derived, disposable computed output* (a cache of an answer), never a second source of truth.
- **Formats:** PDF + Excel/CSV + HTML behind one renderer interface.
- **Heavy/bulk work is async:** render + large aggregations run as jobs on the existing per-tenant worker (job → store output in F10 Files → user downloads when ready). Single small documents (one payslip) render on-demand.

## Performance & replaceability
- **Architect for replaceability, defer polyglot.** Build the renderer interface + the dataset-execution seam in Python now. If profiling ever proves a specific hotspot CPU-bound, swap *just that piece* (the PDF renderer, or one dataset's engine) for a faster sidecar — behind the same contract. Don't pay the polyglot operational tax (per-tenant DB access, auth, deploy, consistency) for unproven benefit.
- **Read-replica ready via the existing command/query separation.** Reads already flow through the query/dataset path, separate from writes. A replica is then "route the reporting read path to a second connection" — no business-logic change. Route **only reporting reads** to the replica (staleness-tolerant); operational reads stay on the primary (read-after-write). Discipline to keep now: **funnel every reporting read through one dataset-execution layer** so "add a replica" is a one-line change. Materialized views replicate to the replica automatically; `REFRESH` runs on the primary.
- **django-tenants caveat (for when a replica is added):** the replica connection must also set the tenant `search_path` per request, exactly like the default connection's tenant middleware. Small wiring task, noted so it isn't a surprise.
- **Result caching** for expensive reports re-opened with identical parameters (caches the answer, not the data).

## Roadmap (each a gated design → plan → build)
1. **Renderer + payslip PDF** (this program's first slice) — the renderer seed (`render_html` + a swappable `html_to_pdf`), a default payslip template, an on-demand download endpoint. ← building now.
2. **Tenant-configurable document templates** — a `DocumentTemplate` per-tenant override (by key) + a template-editing screen, like email templates. Payslip template becomes editable. **Security:** the renderer already blocks external/`file://` resource loading (templates must inline assets as `data:` URIs) — keep that guard, since tenant-editable HTML into the PDF engine is the point where local-file-read / SSRF would otherwise open up. Data is already autoescaped.
3. **Dataset registry + contract** — the capability for modules to register datasets (columns, join keys, permission, strategy); the dataset-execution seam (replica-ready).
4. **Standard reports** — P&L, balance sheet, headcount, payroll cost — code-defined dataset compositions + templates; Excel/CSV output; async + F10 for heavy ones.
5. **Bounded report builder** — the UI over registered datasets (pick/join/filter/group).
6. **Performance tuning** — promote slow datasets to `materialized`/`rollup`; introduce the read replica + result caching when measured.

## Boundaries
Reporting is core/cross-cutting (`easybiz/core/reporting`, like `files`/`notifications`). Modules own their datasets and their report templates/context; reporting owns the generic renderer, the dataset registry/executor, and the builder. No module reads another's tables; everything crosses via the dataset contract.
