from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

from easybiz.core.iam.service import has_permission
from easybiz.core.reporting.documents import DocumentType, register_document_type, render_pdf_document
from easybiz.core.reporting.errors import ReportingError


@dataclass(frozen=True)
class Report:
    """A parameterized, aggregated standard report. `build(params)` returns
    {"context": dict, "columns": [Column], "rows": [dict]} — context feeds the PDF template, columns+
    rows feed CSV + the preview. Its layout is a DocumentType (tenant-customizable like any document)."""

    key: str
    label: str
    permission: str
    build: Callable[[dict], dict]
    default_template: str
    sample_context: dict = field(default_factory=dict)
    params: list[str] = field(default_factory=list)


_reports: dict[str, Report] = {}


def register_report(report: Report) -> None:
    _reports[report.key] = report
    # A report's layout is a document type, so it is editable in the Document templates screen and
    # renders through the same override-or-default path.
    register_document_type(DocumentType(
        key=report.key, label=report.label,
        default_template=report.default_template, sample_context=report.sample_context))


def get_report(key: str) -> Report:
    try:
        return _reports[key]
    except KeyError:
        raise ReportingError(f"unknown report {key!r}", 404)


def list_reports() -> list[Report]:
    return [_reports[k] for k in sorted(_reports)]


def readable_reports(perms: set[str]) -> list[Report]:
    return [r for r in list_reports() if has_permission(perms, r.permission)]


def run_report(key: str, params: dict, *, perms: set[str]) -> dict:
    """Resolve → enforce the report permission (403) → validate params (bad date 422) → build."""
    report = get_report(key)  # 404 unknown
    if not has_permission(perms, report.permission):
        raise ReportingError(f"not permitted to read report {key!r}", 403)
    params = params or {}
    parsed: dict[str, date] = {}
    for name in ("date_from", "date_to"):
        value = params.get(name)
        if value:
            try:
                parsed[name] = date.fromisoformat(value)
            except (ValueError, TypeError):
                raise ReportingError(f"{name} must be an ISO date (YYYY-MM-DD)", 422)
    if "date_from" in parsed and "date_to" in parsed and parsed["date_from"] > parsed["date_to"]:
        raise ReportingError("date_from must not be after date_to", 422)
    return report.build(params)


def render_report_pdf(key: str, params: dict, *, perms: set[str]) -> bytes:
    return render_pdf_document(key, run_report(key, params, perms=perms)["context"])
