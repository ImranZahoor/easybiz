import pytest

from easybiz.core.reporting import datasets as ds
from easybiz.core.reporting.errors import ReportingError


def _register_people():
    if "t.people" not in {d.key for d in ds.list_datasets()}:
        ds.register_dataset(ds.Dataset(
            key="t.people", label="People", permission="hr.employee.read",
            columns=[ds.Column("name", "string", "Name"), ds.Column("status", "string", "Status"),
                     ds.Column("joined", "date", "Joined")],
            filterable=["status"], date_column="joined", join_keys=["employee_id"],
            rows=lambda p: _PEOPLE_ROWS(p),
        ))


_ALL = [
    {"name": "Ada", "status": "active", "joined": "2024-01-01"},
    {"name": "Omar", "status": "terminated", "joined": "2025-06-01"},
]


def _PEOPLE_ROWS(params):
    rows = _ALL
    st = params.get("filters", {}).get("status")
    if st:
        rows = [r for r in rows if r["status"] == st]
    return rows


def test_register_get_list():
    _register_people()
    assert ds.get_dataset("t.people").label == "People"
    assert "t.people" in {d.key for d in ds.list_datasets()}


def test_run_enforces_permission():
    _register_people()
    cols, rows = ds.run_dataset("t.people", {}, perms={"hr.employee.read"})
    assert [c.name for c in cols] == ["name", "status", "joined"]
    assert len(rows) == 2
    with pytest.raises(ReportingError) as e:
        ds.run_dataset("t.people", {}, perms=set())
    assert e.value.status == 403


def test_run_unknown_key_404():
    with pytest.raises(ReportingError) as e:
        ds.run_dataset("t.nope", {}, perms={"*"})
    assert e.value.status == 404


def test_run_rejects_unknown_filter_field():
    _register_people()
    with pytest.raises(ReportingError) as e:
        ds.run_dataset("t.people", {"filters": {"name": "Ada"}}, perms={"hr.employee.read"})
    assert e.value.status == 422


def test_run_filters_and_limit():
    _register_people()
    _, rows = ds.run_dataset("t.people", {"filters": {"status": "active"}}, perms={"hr.employee.read"})
    assert [r["name"] for r in rows] == ["Ada"]
    _, capped = ds.run_dataset("t.people", {"limit": 1}, perms={"hr.employee.read"})
    assert len(capped) == 1


def test_dataset_self_consistency():
    _register_people()
    d = ds.get_dataset("t.people")
    names = {c.name for c in d.columns}
    assert set(d.filterable) <= names and d.date_column in names
    assert set(d.join_keys) <= names | {"employee_id"}  # join keys may be ids not shown as columns
