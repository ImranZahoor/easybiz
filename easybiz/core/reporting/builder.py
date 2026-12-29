from __future__ import annotations

from decimal import Decimal, InvalidOperation

from easybiz.core.reporting.datasets import Column, run_dataset
from easybiz.core.reporting.errors import ReportingError

_AGG_FNS = ("sum", "avg", "count")


def _money(amount: Decimal) -> str:
    return f"{amount:,.2f}"


def run_builder(spec: dict, *, perms: set[str]) -> tuple[list[Column], list[dict]]:
    """Run a single-dataset builder spec: run the dataset (perm/param checks), validate the spec, then
    project the selected columns or group-by + aggregate — all in Python over the dataset rows."""
    spec = spec or {}
    columns, rows = run_dataset(
        spec.get("dataset", ""),
        {k: spec[k] for k in ("filters", "date_from", "date_to") if k in spec},
        perms=perms,
    )
    col_by_name = {c.name: c for c in columns}

    selected = spec.get("columns") or []
    if not selected:
        raise ReportingError("select at least one column", 422)
    unknown = [c for c in selected if c not in col_by_name]
    if unknown:
        raise ReportingError(f"unknown column(s): {', '.join(unknown)}", 422)

    group_by = spec.get("group_by")
    aggregations = spec.get("aggregations") or []

    if not group_by:
        if aggregations:
            raise ReportingError("aggregations require a group_by", 422)
        out_cols = [col_by_name[c] for c in col_by_name if c in selected]  # dataset order
        out_rows = [{c.name: row.get(c.name, "") for c in out_cols} for row in rows]
        return out_cols, out_rows

    if group_by not in col_by_name:
        raise ReportingError(f"group_by is not a column: {group_by!r}", 422)
    for agg in aggregations:
        col, fn = agg.get("column"), agg.get("fn")
        if col not in col_by_name:
            raise ReportingError(f"aggregation on unknown column: {col!r}", 422)
        if fn not in _AGG_FNS:
            raise ReportingError(f"unknown aggregation fn: {fn!r}", 422)
        if fn in ("sum", "avg") and col_by_name[col].type != "number":
            raise ReportingError(f"{fn} needs a number column, not {col!r}", 422)

    groups: dict = {}
    for row in rows:
        key = row.get(group_by, "")
        g = groups.setdefault(key, {"count": 0, "sums": {}})
        g["count"] += 1
        for agg in aggregations:
            if agg["fn"] in ("sum", "avg"):
                try:
                    value = Decimal(str(row.get(agg["column"], "0")).replace(",", "") or "0")
                except (InvalidOperation, ValueError):
                    value = Decimal(0)  # a blank/non-numeric cell in a number column contributes 0
                g["sums"][agg["column"]] = g["sums"].get(agg["column"], Decimal(0)) + value

    out_cols = [Column(group_by, col_by_name[group_by].type, col_by_name[group_by].label),
                Column("count", "number", "Count")]
    for agg in aggregations:
        label = f"{agg['fn'].title()} of {col_by_name[agg['column']].label}"
        out_cols.append(Column(f"{agg['column']}_{agg['fn']}", "number", label))

    out_rows = []
    for key in sorted(groups, key=lambda k: str(k)):
        g = groups[key]
        out = {group_by: key, "count": g["count"]}
        for agg in aggregations:
            total = g["sums"].get(agg["column"], Decimal(0))
            value = total / g["count"] if (agg["fn"] == "avg" and g["count"]) else total
            out[f"{agg['column']}_{agg['fn']}"] = _money(value)
        out_rows.append(out)
    return out_cols, out_rows


# --- saved reports -----------------------------------------------------------


def _dataset_perm(dataset_key: str) -> str:
    from easybiz.core.reporting.datasets import get_dataset
    return get_dataset(dataset_key).permission  # 404 for unknown dataset


def _require_dataset_readable(spec: dict, perms: set[str]) -> None:
    from easybiz.core.iam.service import has_permission
    if not has_permission(perms, _dataset_perm(spec.get("dataset", ""))):
        raise ReportingError("not permitted to read this report's dataset", 403)


def create_saved_report(name: str, spec: dict, *, perms: set[str], actor_id=None):
    """Save a builder spec as a named report. Requires the spec's dataset read permission and that the
    spec is valid (validated by running it once)."""
    from easybiz.core.reporting.models import SavedReport
    name = (name or "").strip()
    if not name:
        raise ReportingError("name is required", 422)
    run_builder(spec, perms=perms)  # validates perm (403) + spec (422) before persisting
    return SavedReport.objects.create(name=name, dataset_key=spec.get("dataset", ""), spec=spec, created_by=actor_id)


def update_saved_report(report_id, changes: dict, *, perms: set[str]):
    from easybiz.core.reporting.models import SavedReport
    report = SavedReport.objects.filter(id=report_id).first()
    if report is None:
        raise ReportingError("saved report not found", 404)
    _require_dataset_readable({"dataset": report.dataset_key}, perms)
    if "spec" in changes:
        run_builder(changes["spec"], perms=perms)  # re-validate the new spec
        report.spec = changes["spec"]
        report.dataset_key = changes["spec"].get("dataset", report.dataset_key)
    if "name" in changes:
        name = (changes["name"] or "").strip()
        if not name:
            raise ReportingError("name is required", 422)
        report.name = name
    report.save()
    return report


def delete_saved_report(report_id, *, perms: set[str]) -> None:
    from easybiz.core.reporting.models import SavedReport
    report = SavedReport.objects.filter(id=report_id).first()
    if report is None:
        raise ReportingError("saved report not found", 404)
    _require_dataset_readable({"dataset": report.dataset_key}, perms)
    report.delete()


def list_saved_reports(perms: set[str]):
    """Saved reports whose dataset the caller may read."""
    from easybiz.core.iam.service import has_permission
    from easybiz.core.reporting.datasets import list_datasets
    from easybiz.core.reporting.models import SavedReport
    readable = {d.key for d in list_datasets() if has_permission(perms, d.permission)}
    return [r for r in SavedReport.objects.order_by("name") if r.dataset_key in readable]


def run_saved_report(report_id, *, perms: set[str]) -> tuple[list[Column], list[dict]]:
    """Run a saved report — the dataset permission is re-enforced at run time (via run_builder)."""
    from easybiz.core.reporting.models import SavedReport
    report = SavedReport.objects.filter(id=report_id).first()
    if report is None:
        raise ReportingError("saved report not found", 404)
    return run_builder(report.spec, perms=perms)
