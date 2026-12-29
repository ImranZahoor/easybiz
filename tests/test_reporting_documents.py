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


def test_override_data_is_autoescaped(synced, db_tenant):
    _register_sample()
    with tenant_context(db_tenant):
        docs.set_template("sample_doc", "X {{ name }}")
        out = docs.render_document("sample_doc", {"name": "<b>hi</b>"})
        assert "&lt;b&gt;hi&lt;/b&gt;" in out and "<b>hi</b>" not in out  # data escaped under an override


def test_set_template_rejects_a_template_that_only_fails_at_pdf_time(synced, db_tenant):
    # A body that renders as HTML but references a blocked resource must be refused at save (validated
    # through the full PDF path), so it can never break live generation.
    _register_sample()
    with tenant_context(db_tenant):
        with pytest.raises(ReportingError):
            docs.set_template("sample_doc", '<img src="file:///etc/passwd">')
        # nothing persisted → still the default
        assert docs.render_document("sample_doc", {"name": "Ada"}) == "Hello Ada"


def test_set_template_rejects_disallowed_tags(synced, db_tenant):
    _register_sample()
    with tenant_context(db_tenant):
        for body in ("{% load x %}hi", "{% include 'secret.html' %}", "{% debug %}"):
            with pytest.raises(ReportingError):
                docs.set_template("sample_doc", body)
        # but ordinary logic tags are fine
        docs.set_template("sample_doc", "{% if name %}Hi {{ name }}{% endif %}")
        assert docs.render_document("sample_doc", {"name": "Ada"}) == "Hi Ada"
