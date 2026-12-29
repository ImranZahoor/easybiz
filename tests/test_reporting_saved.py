import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.reporting import builder as b
from easybiz.core.reporting import datasets as ds
from easybiz.core.reporting.datasets import Column
from easybiz.core.reporting.errors import ReportingError

_ROWS = [{"dept": "Eng", "net": "1000"}, {"dept": "Ops", "net": "2000"}]


def _register():
    if "t.saved" not in {d.key for d in ds.list_datasets()}:
        ds.register_dataset(ds.Dataset(
            key="t.saved", label="Saved DS", permission="hr.employee.read",
            columns=[Column("dept", "string", "Dept"), Column("net", "number", "Net")],
            filterable=[], rows=lambda p: _ROWS))


_SPEC = {"dataset": "t.saved", "columns": ["dept", "net"]}


def test_create_run_and_perm_recheck(synced, db_tenant):
    _register()
    with tenant_context(db_tenant):
        r = b.create_saved_report("My report", _SPEC, perms={"hr.employee.read"})
        cols, rows = b.run_saved_report(r.id, perms={"hr.employee.read"})
        assert len(rows) == 2 and [c.name for c in cols] == ["dept", "net"]
        # a viewer lacking the dataset perm is blocked even on a saved report
        with pytest.raises(ReportingError) as e:
            b.run_saved_report(r.id, perms=set())
        assert e.value.status == 403


def test_create_requires_dataset_perm_and_valid_spec(synced, db_tenant):
    _register()
    with tenant_context(db_tenant):
        with pytest.raises(ReportingError) as e1:
            b.create_saved_report("x", _SPEC, perms=set())  # lacks dataset perm
        assert e1.value.status == 403
        with pytest.raises(ReportingError) as e2:
            b.create_saved_report("x", {"dataset": "t.saved", "columns": ["nope"]}, perms={"hr.employee.read"})
        assert e2.value.status == 422


def test_list_filtered_by_dataset_perm_and_delete(synced, db_tenant):
    _register()
    with tenant_context(db_tenant):
        r = b.create_saved_report("R", _SPEC, perms={"hr.employee.read"})
        assert [x.id for x in b.list_saved_reports({"hr.employee.read"})] == [r.id]
        assert b.list_saved_reports(set()) == []  # not visible without dataset perm
        b.delete_saved_report(r.id, perms={"hr.employee.read"})
        assert b.list_saved_reports({"hr.employee.read"}) == []


def test_run_missing_404(synced, db_tenant):
    with tenant_context(db_tenant):
        with pytest.raises(ReportingError) as e:
            b.run_saved_report(uuid.uuid4(), perms={"*"})
        assert e.value.status == 404


def test_update_saved_report_rename_and_respec(synced, db_tenant):
    _register()
    with tenant_context(db_tenant):
        r = b.create_saved_report("Old", _SPEC, perms={"hr.employee.read"})
        # rename
        b.update_saved_report(r.id, {"name": "New"}, perms={"hr.employee.read"})
        r.refresh_from_db()
        assert r.name == "New"
        # re-spec to a valid new column set
        b.update_saved_report(r.id, {"spec": {"dataset": "t.saved", "columns": ["dept"]}}, perms={"hr.employee.read"})
        r.refresh_from_db()
        assert r.spec["columns"] == ["dept"]


def test_update_requires_dataset_perm_and_revalidates(synced, db_tenant):
    _register()
    with tenant_context(db_tenant):
        r = b.create_saved_report("R", _SPEC, perms={"hr.employee.read"})
        # lacks the dataset perm → 403
        with pytest.raises(ReportingError) as e1:
            b.update_saved_report(r.id, {"name": "x"}, perms=set())
        assert e1.value.status == 403
        # a broken new spec → 422, not saved
        with pytest.raises(ReportingError) as e2:
            b.update_saved_report(r.id, {"spec": {"dataset": "t.saved", "columns": ["nope"]}}, perms={"hr.employee.read"})
        assert e2.value.status == 422
        r.refresh_from_db()
        assert r.spec["columns"] == ["dept", "net"]  # unchanged
