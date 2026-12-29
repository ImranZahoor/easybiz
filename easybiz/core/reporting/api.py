from django.http import HttpResponse
from ninja import Router, Schema
from ninja.errors import HttpError

from easybiz.core.api.security import perm
from easybiz.core.reporting import documents as docs
from easybiz.core.reporting.errors import ReportingError
from easybiz.core.reporting.models import DocumentTemplate

router = Router(tags=["reporting"])


class DocumentTemplateOut(Schema):
    key: str
    label: str
    default_template: str
    body: str | None  # the tenant override, or None when using the default
    variables: list[str]  # sample-context field names the template can use


class DocumentTemplateIn(Schema):
    body: str


def _out(doc_type) -> DocumentTemplateOut:
    override = DocumentTemplate.objects.filter(key=doc_type.key).first()
    return DocumentTemplateOut(
        key=doc_type.key, label=doc_type.label, default_template=doc_type.default_template,
        body=override.body if override is not None else None,
        variables=sorted(doc_type.sample_context.keys()),
    )


@router.get("/document-templates", auth=perm("core.settings.read"), response=list[DocumentTemplateOut])
def list_document_templates(request):
    """Every registered document type with its default, the tenant override (if any), and variables."""
    return [_out(t) for t in docs.list_document_types()]


@router.put("/document-templates/{key}", auth=perm("core.settings.manage"), response=DocumentTemplateOut)
def set_document_template(request, key: str, data: DocumentTemplateIn):
    """Save a per-tenant override for a known document type. Unknown key → 404; a body that fails to
    render → 422 (and nothing is saved)."""
    doc_type = _doc_type_or_404(key)
    try:
        docs.set_template(key, data.body)
    except ReportingError as exc:
        raise HttpError(422, str(exc))
    return _out(doc_type)


def _doc_type_or_404(key: str):
    match = next((t for t in docs.list_document_types() if t.key == key), None)
    if match is None:
        raise HttpError(404, f"unknown document type {key!r}")
    return match


@router.delete("/document-templates/{key}", auth=perm("core.settings.manage"), response=DocumentTemplateOut)
def clear_document_template(request, key: str):
    """Remove the override, reverting to the code default."""
    doc_type = _doc_type_or_404(key)
    docs.clear_template(key)
    return _out(doc_type)


@router.get("/document-templates/{key}/preview", auth=perm("core.settings.read"))
def preview_document_template(request, key: str):
    """Render the document's effective template against its sample context → inline PDF."""
    doc_type = _doc_type_or_404(key)
    pdf = docs.render_pdf_document(key, doc_type.sample_context)
    response = HttpResponse(pdf, content_type="application/pdf")
    response["Content-Disposition"] = f'inline; filename="{key}-preview.pdf"'
    return response
