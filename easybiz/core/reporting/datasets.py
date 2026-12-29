from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

from easybiz.core.iam.service import has_permission
from easybiz.core.reporting.errors import ReportingError

MAX_ROWS = 5000  # hard cap on a single dataset run

ColumnType = str  # "string" | "number" | "date" | "boolean"


@dataclass(frozen=True)
class Column:
    name: str
    type: ColumnType
    label: str


@dataclass(frozen=True)
class Dataset:
    """A registered, permissioned report dataset: a declared field set + a parameterized read query.
    `rows(params)` runs in the tenant schema and returns dicts keyed by column name."""

    key: str
    label: str
    permission: str
    columns: list[Column]
    rows: Callable[[dict], list[dict]]
    filterable: list[str] = field(default_factory=list)
    date_column: str | None = None
    join_keys: list[str] = field(default_factory=list)
    strategy: str = "live"


_datasets: dict[str, Dataset] = {}


def register_dataset(dataset: Dataset) -> None:
    _datasets[dataset.key] = dataset  # idempotent (app ready may run more than once)


def get_dataset(key: str) -> Dataset:
    try:
        return _datasets[key]
    except KeyError:
        raise ReportingError(f"unknown dataset {key!r}", 404)


def list_datasets() -> list[Dataset]:
    return [_datasets[k] for k in sorted(_datasets)]


def readable_datasets(perms: set[str]) -> list[Dataset]:
    """Datasets the caller may read, by each dataset's declared permission."""
    return [d for d in list_datasets() if has_permission(perms, d.permission)]


def run_dataset(key: str, params: dict, *, perms: set[str]) -> tuple[list[Column], list[dict]]:
    """The single execution seam every reporting read goes through: resolve → enforce the dataset's
    permission → validate params against the declared schema → run → cap. (The point a read replica
    would later be routed through.)"""
    dataset = get_dataset(key)  # 404 for unknown key
    if not has_permission(perms, dataset.permission):
        raise ReportingError(f"not permitted to read dataset {key!r}", 403)

    params = params or {}
    filters = params.get("filters") or {}
    unknown = set(filters) - set(dataset.filterable)
    if unknown:
        raise ReportingError(f"not a filterable field: {', '.join(sorted(unknown))}", 422)
    if (params.get("date_from") or params.get("date_to")) and not dataset.date_column:
        raise ReportingError("this dataset has no date range", 422)
    for field_name in ("date_from", "date_to"):  # parse early so a bad date is 422, not a 500 in the ORM
        value = params.get(field_name)
        if value:
            try:
                date.fromisoformat(value)
            except (ValueError, TypeError):
                raise ReportingError(f"{field_name} must be an ISO date (YYYY-MM-DD)", 422)

    limit = params.get("limit")
    if limit is not None and (not isinstance(limit, int) or limit <= 0):
        raise ReportingError("limit must be a positive integer", 422)
    cap = min(limit or MAX_ROWS, MAX_ROWS)

    # Hand `rows()` the effective cap so it can bound the query (not just slice the result) — keeps a
    # no-filter run on a large tenant from loading the whole table into memory.
    rows = dataset.rows({**params, "limit": cap})[:cap]
    return dataset.columns, rows
