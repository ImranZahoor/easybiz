# Payslip PDF — design (reporting slice 1)

## Intent
Deliver a downloadable, server-rendered **payslip PDF**, and in doing so plant the **renderer seed** of the reporting program (a generic, swappable HTML→PDF renderer the rest of reporting will reuse).

## Scope (this slice)
- **Core renderer** (`easybiz/core/reporting/renderer.py`):
  - `render_html(template: str, context: dict) -> str` — Django Template language, autoescaping on (mirrors `notifications.service._render`).
  - `html_to_pdf(html: str) -> bytes` — the swappable PDF adapter; **xhtml2pdf** for v1 (pure-Python, no native deps). Returns PDF bytes; raises `ReportingError` on a render failure. The interface is what callers depend on, so WeasyPrint (richer CSS) can replace it later without touching callers.
- **Payslip document** (in payroll — it owns the payslip):
  - A context builder: Payslip + lines → `{employee, employee_no, period, currency, number, earnings[], deductions[], employer_contributions[], gross, total_deductions, net}` (lines grouped by `ComponentKind`, only `shown_on_payslip`).
  - A **default payslip template** (code constant for now; tenant-configurable override is slice 2): company/tenant name header, employee + period block, earnings table, deductions table, net-pay highlight, employer-contribution note.
  - `payslip_pdf(payslip_id) -> bytes` — fetch (`queries.payslip_detail`), build context, render → PDF.
- **Endpoint** `GET /api/payroll/payslips/{payslip_id}/pdf`:
  - Returns `application/pdf` with `Content-Disposition: attachment; filename="payslip-<number>.pdf"`.
  - Permission: `payroll.payslip.read` for any payslip; a self-service caller reaching their **own** payslip needs only `payroll.payslip.read_own` (mirror the existing payslip read split). 404 for a missing payslip.
- **Frontend**: a **Download PDF** button on the payslip detail (and My payslips row action) that GETs the endpoint and triggers a browser download (authenticated fetch → blob → object URL).

## Out of scope (later slices, in the overview)
- Tenant-configurable template model + editor (slice 2) — v1 uses the code default.
- Storing the PDF in F10 / bulk async generation (payslips are small + deterministic from the immutable payslip record, so render on-demand; storage/caching when bulk export arrives).
- Excel/CSV, datasets, the builder.

## Boundaries
`core/reporting` owns the generic renderer. Payroll owns the payslip template + context + endpoint and imports the core renderer (core import allowed). No new cross-module coupling.

## Review focus
1. PDF endpoint returns a valid PDF (`%PDF` header), `application/pdf`, attachment filename, 200.
2. Permissions: no `payroll.payslip.read`/`read_own` → 403; missing payslip → 404; a `read_own` caller can fetch their own but not another's.
3. Context grouping: earnings vs deductions vs employer-contributions split correctly; gross/total_deductions/net match the stored payslip; only `shown_on_payslip` lines appear; a 0-deduction payslip renders.
4. Money formatting is from the stored line amounts (no recompute); currency shown.
5. Renderer: `render_html` autoescapes context values (no template injection from data); `html_to_pdf` raises `ReportingError` on malformed HTML rather than returning empty bytes.

## Tasks
1. **Core renderer** — `core/reporting/{__init__,renderer,errors}.py`: `render_html`, `html_to_pdf` (xhtml2pdf), `ReportingError`. Tests: HTML render substitutes + autoescapes; `html_to_pdf` returns `%PDF…`; bad input raises.
2. **Payslip PDF (payroll)** — context builder + default template + `payslip_pdf(id)`. Tests: context groups lines + totals; `payslip_pdf` returns a PDF containing the employee no / net (render HTML asserts, PDF smoke).
3. **Endpoint + perms** — `GET …/payslips/{id}/pdf`. Tests: 200 + application/pdf + filename; 403 without perm; 404 missing; read_own-own vs other.
4. **Frontend** — Download PDF action on payslip detail + My payslips; authed fetch → blob download. Test: button present (with perm) + triggers the fetch.
