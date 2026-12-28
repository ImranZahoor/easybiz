from io import BytesIO

from django.template import Context, Template
from xhtml2pdf import pisa

from easybiz.core.reporting.errors import ReportingError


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
