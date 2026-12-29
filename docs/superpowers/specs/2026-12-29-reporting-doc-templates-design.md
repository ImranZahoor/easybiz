# Tenant-configurable document templates — design (reporting slice 2)

## Intent
Make rendered documents (starting with the payslip) **tenant-editable**, exactly like email templates: a per-tenant HTML override per document type, falling back to the code default. Admins edit the layout + see a preview, without a deploy.

## Approach (mirrors notifications templates)
- **Document-type registry** (`core/reporting/documents.py`) — the generic catalog, like notification `kinds`. A `DocumentType(key, label, default_template, sample_context)`; `register_document_type` / `get_document_type` / `list_document_types`. Modules register their types at app-`ready()` (payroll registers `payslip`). `sample_context` is a representative context used for preview.
- **Per-tenant override** (`core/reporting/models.py`) — `DocumentTemplate(key unique, body, updated_at)`, tenant-schema table (`report_document_template`). An override row holds the edited HTML body for a key.
- **Resolution** — `render_document(key, context) -> str`: the tenant override body if one exists, else the registered type's `default_template`; rendered via the existing `render_html` (Django templates, autoescaped). `render_pdf_document(key, context) -> bytes` = `html_to_pdf(render_document(...))`.
- **Payslip wiring** — payroll's `payslip_pdf` calls `render_pdf_document("payslip", ctx)`; the current `PAYSLIP_TEMPLATE` becomes the registered type's default. No payslip behaviour change when no override exists.

## API (core, `/document-templates`)
- `GET /document-templates` (`core.settings.read`) — every registered type: key, label, default_template, the current override body (or null), and the sample-context variable names (so the editor can show available fields).
- `PUT /document-templates/{key}` (`core.settings.manage`) — upsert the override body for a known key (404 unknown key). Body is validated by attempting a render against the type's sample context (a broken template → 422 with the error, never saved).
- `DELETE /document-templates/{key}` (`core.settings.manage`) — remove the override (revert to default).
- `GET /document-templates/{key}/preview` (`core.settings.read`) — render the key against its sample context → **PDF** (`application/pdf`, inline), using the *draft* body if one is passed as a query/body param, else the saved override/default — so the editor previews unsaved edits. (v1: preview the saved/default; a draft-preview param is a nice-to-have — include if cheap.)

## FE
A **Document templates** screen under Company/Settings: list the registered types; pick one → an editor (HTML textarea) showing the default as a starting point + the available variables; **Save** (PUT), **Revert to default** (DELETE), and **Preview** (opens the PDF). Mirrors the notifications-admin template section.

## Security (carried from slice 1)
- Data is autoescaped by `render_html`. The template body itself is now tenant-authored HTML → the renderer's existing `link_callback` already blocks `file://`/remote asset loading (local-file-read/SSRF); assets must be inlined as `data:` URIs. This is the slice this guard was built for.
- Write gated on `core.settings.manage`; a saved template is validated-by-render before persistence so a broken override can't break live payslip generation. Even so, `render_document` falls back safely and `payslip_pdf` surfaces `ReportingError` rather than a half-document.

## Non-goals
- Not per-locale templates yet (single body per key; locale can extend the unique key later like notifications do).
- Not a WYSIWYG editor (raw HTML textarea + preview, matching email templates).
- No new permission (reuses `core.settings.read`/`manage`).

## Review focus
1. No override → payslip renders identically to today (default). Override present → used. Delete → reverts.
2. A broken template body (bad `{% %}`) on PUT → 422, not saved; existing payslip generation still works.
3. Unknown key → 404 on PUT/preview.
4. Autoescape still holds with a tenant body; `link_callback` still blocks external resources in an override.
5. Perms: read vs manage enforced.

## Tasks
1. **Registry + model + resolution** (`core/reporting`): `DocumentType` + registry, `DocumentTemplate` model + migration, `render_document` / `render_pdf_document`. Tests: default vs override vs revert; unknown key raises.
2. **Payroll wiring**: register the `payslip` type (default = current template, + sample_context); `payslip_pdf` → `render_pdf_document`. Tests: payslip PDF unchanged without override; override changes output.
3. **API**: list / put (validate-by-render) / delete / preview. Tests: CRUD + 422 bad body + 404 unknown + perms.
4. **FE**: Document templates settings screen (list/edit/save/revert/preview). Tests: lists types, saves an override, reverts.
