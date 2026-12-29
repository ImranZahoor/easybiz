import pytest

from easybiz.core.reporting import builder as b
from easybiz.core.reporting import datasets as ds
from easybiz.core.reporting.datasets import Column
from easybiz.core.reporting.errors import ReportingError

_ROWS = [
    {"dept": "Eng", "name": "Ada", "net": "1000"},
    {"dept": "Eng", "name": "Omar", "net": "1500"},
    {"dept": "Ops", "name": "Sara", "net": "2000"},
]


def _register():
    if "t.people" not in {d.key for d in ds.list_datasets()}:
        ds.register_dataset(ds.Dataset(
            key="t.people", label="People", permission="hr.employee.read",
            columns=[Column("dept", "string", "Dept"), Column("name", "string", "Name"), Column("net", "number", "Net")],
            filterable=["dept"], rows=lambda p: [r for r in _ROWS if not p.get("filters", {}).get("dept") or r["dept"] == p["filters"]["dept"]],
        ))


def test_projection_selects_columns_in_dataset_order():
    _register()
    cols, rows = b.run_builder({"dataset": "t.people", "columns": ["name", "dept"]}, perms={"hr.employee.read"})
    assert [c.name for c in cols] == ["dept", "name"]  # dataset order, not spec order
    assert rows[0] == {"dept": "Eng", "name": "Ada"}


def test_group_by_with_sum_and_count():
    _register()
    cols, rows = b.run_builder(
        {"dataset": "t.people", "columns": ["dept", "net"], "group_by": "dept",
         "aggregations": [{"column": "net", "fn": "sum"}]},
        perms={"hr.employee.read"})
    names = [c.name for c in cols]
    assert "dept" in names and "count" in names
    by = {r["dept"]: r for r in rows}
    assert by["Eng"]["count"] == 2 and by["Eng"]["net_sum"] == "2,500.00"
    assert by["Ops"]["count"] == 1 and by["Ops"]["net_sum"] == "2,000.00"


def test_permission_enforced():
    _register()
    with pytest.raises(ReportingError) as e:
        b.run_builder({"dataset": "t.people", "columns": ["name"]}, perms=set())
    assert e.value.status == 403


def test_validation_errors_422():
    _register()
    for spec in (
        {"dataset": "t.people", "columns": []},                                   # empty columns
        {"dataset": "t.people", "columns": ["nope"]},                             # unknown column
        {"dataset": "t.people", "columns": ["dept"], "group_by": "nope"},         # bad group_by
        {"dataset": "t.people", "columns": ["name"], "aggregations": [{"column": "name", "fn": "sum"}]},  # sum on non-number
        {"dataset": "t.people", "columns": ["net"], "aggregations": [{"column": "net", "fn": "bogus"}]},  # bad fn
    ):
        with pytest.raises(ReportingError) as e:
            b.run_builder(spec, perms={"hr.employee.read"})
        assert e.value.status == 422, spec


def test_group_by_with_avg():
    _register()
    cols, rows = b.run_builder(
        {"dataset": "t.people", "columns": ["dept", "net"], "group_by": "dept",
         "aggregations": [{"column": "net", "fn": "avg"}]},
        perms={"hr.employee.read"})
    by = {r["dept"]: r for r in rows}
    assert by["Eng"]["net_avg"] == "1,250.00"  # (1000+1500)/2
    assert by["Ops"]["net_avg"] == "2,000.00"
