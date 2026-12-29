import pytest
from django_tenants.utils import tenant_context

from easybiz.core.reporting import documents as docs
from easybiz.core.reporting.errors import ReportingError


def _register_sample():
    if "sample_doc" not in {t.key for t in docs.list_document_types()}:
        docs.register_document_type(docs.DocumentType(
            key="sample_doc", label="Sample", default_template="Hello {{ name }}",
            sample_context={"name": "World"}))


def test_render_uses_default_then_override(synced, db_tenant):
    _register_sample()
    with tenant_context(db_tenant):
        assert docs.render_document("sample_doc", {"name": "Ada"}) == "Hello Ada"
        docs.set_template("sample_doc", "Hi {{ name }}!")
        assert docs.render_document("sample_doc", {"name": "Ada"}) == "Hi Ada!"
        docs.clear_template("sample_doc")
        assert docs.render_document("sample_doc", {"name": "Ada"}) == "Hello Ada"


def test_unknown_key_raises():
    with pytest.raises(ReportingError):
        docs.get_document_type("nope")


def test_render_pdf_document_returns_pdf(synced, db_tenant):
    _register_sample()
    with tenant_context(db_tenant):
        assert docs.render_pdf_document("sample_doc", {"name": "Ada"}).startswith(b"%PDF")
