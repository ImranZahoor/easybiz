from __future__ import annotations

from dataclasses import dataclass, field

from easybiz.core.reporting.errors import ReportingError
from easybiz.core.reporting.models import DocumentTemplate
from easybiz.core.reporting.renderer import html_to_pdf, render_html


@dataclass(frozen=True)
class DocumentType:
    """A renderable document (e.g. payslip): its code-default template + a sample context for preview."""

    key: str
    label: str
    default_template: str
    sample_context: dict = field(default_factory=dict)


_types: dict[str, DocumentType] = {}


def register_document_type(doc_type: DocumentType) -> None:
    _types[doc_type.key] = doc_type  # idempotent re-register (app ready may run more than once)


def get_document_type(key: str) -> DocumentType:
    try:
        return _types[key]
    except KeyError:
        raise ReportingError(f"unknown document type {key!r}")


def list_document_types() -> list[DocumentType]:
    return [_types[k] for k in sorted(_types)]


def set_template(key: str, body: str) -> DocumentTemplate:
    """Upsert the per-tenant override for a known document type; the body must render (a bad template
    raises ReportingError and nothing is saved)."""
    doc_type = get_document_type(key)
    try:
        render_html(body, doc_type.sample_context)  # validate-by-render
    except ReportingError:
        raise
    except Exception as exc:  # noqa: BLE001 — Django template syntax/render errors → a clean validation error
        raise ReportingError(f"invalid template: {exc}") from exc
    row, _ = DocumentTemplate.objects.update_or_create(key=key, defaults={"body": body})
    return row


def clear_template(key: str) -> None:
    DocumentTemplate.objects.filter(key=key).delete()


def template_body(key: str) -> str:
    """The effective template body: the tenant override if present, else the code default."""
    override = DocumentTemplate.objects.filter(key=key).first()
    return override.body if override is not None else get_document_type(key).default_template


def render_document(key: str, context: dict) -> str:
    return render_html(template_body(key), context)


def render_pdf_document(key: str, context: dict) -> bytes:
    return html_to_pdf(render_document(key, context))
