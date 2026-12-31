from io import BytesIO

from django.template import Context, Template
from openpyxl import Workbook
from xhtml2pdf import pisa

from easybiz.core.reporting.errors import ReportingError

_FORMULA_PREFIXES = ("=", "+", "-", "@")


def rows_to_xlsx(columns, rows: list[dict], *, sheet_name: str = "Report") -> bytes:
    """Dataset columns + rows to an .xlsx workbook. Text cells starting with a formula character are
    quote-prefixed (the same injection guard as the CSV export)."""
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_name[:31]  # Excel caps sheet names at 31 chars
    ws.append([c.label for c in columns])
    for row in rows:
        ws.append([_xlsx_safe(row.get(c.name, ""), c.type) for c in columns])
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _xlsx_safe(value, column_type: str):
    if value is None or value == "":
        return ""
    if column_type == "number":
        try:
            return float(value)
        except (TypeError, ValueError):
            pass
    text = str(value)
    return "'" + text if text[:1] in _FORMULA_PREFIXES else text


def render_html(template: str, context: dict) -> str:
    """Render a template string with the Django template language, autoescaping context values so
    report data can never inject markup/template syntax. Same mechanism as email templates."""
    return Template(template).render(Context(context, autoescape=True))


def _no_external_resources(uri: str, rel):
    """Block the renderer from fetching file:// or remote assets (local-file-read / SSRF guard).
    Templates must inline assets as `data:` URIs. Matters once templates become tenant-editable."""
    if uri.startswith("data:"):
        return uri
    raise ReportingError(f"external resource not allowed in a report template: {uri}")


def html_to_pdf(html: str) -> bytes:
    """Render HTML to PDF bytes. The swappable renderer seam: xhtml2pdf for v1 (no native deps); a
    richer engine (e.g. WeasyPrint) can replace this without touching callers."""
    buf = BytesIO()
    try:
        result = pisa.CreatePDF(src=html, dest=buf, encoding="utf-8", link_callback=_no_external_resources)
    except Exception as exc:  # noqa: BLE001 — any renderer failure is surfaced as ReportingError
        raise ReportingError(f"PDF render failed: {exc}") from exc
    if result.err:
        raise ReportingError("PDF render reported errors")
    data = buf.getvalue()
    if not data.startswith(b"%PDF"):
        raise ReportingError("PDF render produced no document")
    return data
