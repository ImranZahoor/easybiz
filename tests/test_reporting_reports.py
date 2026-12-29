import pytest
from django_tenants.utils import tenant_context

from easybiz.core.reporting import documents as docs
from easybiz.core.reporting import reports as rep
from easybiz.core.reporting.datasets import Column
from easybiz.core.reporting.errors import ReportingError


def _register_sample():
    if "t.summary" not in {r.key for r in rep.list_reports()}:
        rep.register_report(rep.Report(
            key="t.summary", label="Summary", permission="hr.employee.read", params=["date_from"],
            build=lambda p: {
                "context": {"title": "Summary", "total": sum(r["n"] for r in _ROWS)},
                "columns": [Column("name", "string", "Name"), Column("n", "number", "N")],
                "rows": _ROWS,
            },
            default_template="<h1>{{ title }}</h1><p>Total {{ total }}</p>",
            sample_context={"title": "Summary", "total": 0},
        ))


_ROWS = [{"name": "A", "n": 2}, {"name": "B", "n": 3}]


def test_register_report_also_registers_document_type():
    _register_sample()
    assert rep.get_report("t.summary").label == "Summary"
    assert docs.get_document_type("t.summary").label == "Summary"  # layout editable via templates


def test_run_report_enforces_permission():
    _register_sample()
    out = rep.run_report("t.summary", {}, perms={"hr.employee.read"})
    assert out["context"]["total"] == 5 and [r["name"] for r in out["rows"]] == ["A", "B"]
    with pytest.raises(ReportingError) as e:
        rep.run_report("t.summary", {}, perms=set())
    assert e.value.status == 403


def test_run_report_unknown_404_and_bad_date_422():
    _register_sample()
    with pytest.raises(ReportingError) as e1:
        rep.run_report("t.nope", {}, perms={"*"})
    assert e1.value.status == 404
    with pytest.raises(ReportingError) as e2:
        rep.run_report("t.summary", {"date_from": "bad"}, perms={"*"})
    assert e2.value.status == 422


def test_render_report_pdf(synced, db_tenant):
    _register_sample()
    with tenant_context(db_tenant):
        assert rep.render_report_pdf("t.summary", {}, perms={"*"}).startswith(b"%PDF")
