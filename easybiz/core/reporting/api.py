import csv
import io
from uuid import UUID

from django.http import HttpResponse
from ninja import Router, Schema
from ninja.errors import HttpError
from ninja.responses import Status

from easybiz.core.api.security import authenticated, perm
from easybiz.core.iam import service as iam
from easybiz.core.reporting import builder as bld
from easybiz.core.reporting import datasets as ds
from easybiz.core.reporting import documents as docs
from easybiz.core.reporting import renderer
from easybiz.core.reporting import reports as rep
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


# --- datasets ----------------------------------------------------------------


class ColumnOut(Schema):
    name: str
    type: str
    label: str


class DatasetOut(Schema):
    key: str
    label: str
    columns: list[ColumnOut]
    filterable: list[str]
    date_column: str | None
    join_keys: list[str]


class DatasetRunIn(Schema):
    filters: dict[str, str] = {}
    date_from: str | None = None
    date_to: str | None = None
    limit: int | None = None


class DatasetRunOut(Schema):
    columns: list[ColumnOut]
    rows: list[dict]


def _csv_safe(value):
    """Neutralize spreadsheet formula injection: a cell starting with = + - @ is prefixed with a
    single quote so Excel/Sheets treat it as text, not a formula."""
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in ("=", "+", "-", "@") else text


def _dataset_out(d) -> DatasetOut:
    return DatasetOut(
        key=d.key, label=d.label,
        columns=[ColumnOut(name=c.name, type=c.type, label=c.label) for c in d.columns],
        filterable=d.filterable, date_column=d.date_column, join_keys=d.join_keys,
    )


@router.get("/datasets", auth=perm("core.settings.read"), response=list[DatasetOut])
def list_datasets(request):
    """Datasets the caller may read (filtered by each dataset's own permission)."""
    perms = iam.permissions_for(request.auth.id)
    return [_dataset_out(d) for d in ds.readable_datasets(perms)]


def _run(request, key: str, data: DatasetRunIn):
    perms = iam.permissions_for(request.auth.id)
    try:
        return ds.run_dataset(key, data.model_dump(exclude_none=True), perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))


@router.post("/datasets/{key}/run", auth=authenticated, response=DatasetRunOut)
def run_dataset(request, key: str, data: DatasetRunIn):
    """Run a dataset with filters → typed rows. The dataset's own permission is enforced (403)."""
    columns, rows = _run(request, key, data)
    return DatasetRunOut(columns=[ColumnOut(name=c.name, type=c.type, label=c.label) for c in columns], rows=rows)


@router.post("/datasets/{key}/export", auth=authenticated)
def export_dataset(request, key: str, data: DatasetRunIn, fmt: str = "csv"):
    """Run a dataset and return its rows as a CSV (default) or XLSX download."""
    columns, rows = _run(request, key, data)
    if fmt == "xlsx":
        content = renderer.rows_to_xlsx(columns, rows, sheet_name=key.split(".")[-1])
        response = HttpResponse(
            content, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        response["Content-Disposition"] = f'attachment; filename="{key}.xlsx"'
        return response
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([c.label for c in columns])
    for row in rows:
        writer.writerow([_csv_safe(row.get(c.name, "")) for c in columns])
    response = HttpResponse(buf.getvalue(), content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{key}.csv"'
    return response


# --- standard reports --------------------------------------------------------


class ReportOut(Schema):
    key: str
    label: str
    params: list[str]


class ReportRunIn(Schema):
    date_from: str | None = None
    date_to: str | None = None


class ReportRunOut(Schema):
    columns: list[ColumnOut]
    rows: list[dict]
    context: dict


@router.get("/reports", auth=perm("core.settings.read"), response=list[ReportOut])
def list_reports(request):
    """Standard reports the caller may read (filtered by each report's permission)."""
    perms = iam.permissions_for(request.auth.id)
    return [ReportOut(key=r.key, label=r.label, params=r.params) for r in rep.readable_reports(perms)]


def _run_report(request, key: str, data: ReportRunIn) -> dict:
    perms = iam.permissions_for(request.auth.id)
    try:
        return rep.run_report(key, data.model_dump(exclude_none=True), perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))


@router.post("/reports/{key}/run", auth=authenticated, response=ReportRunOut)
def run_report(request, key: str, data: ReportRunIn):
    """Run a standard report → columns/rows (preview + CSV) + context (for the PDF)."""
    out = _run_report(request, key, data)
    return ReportRunOut(
        columns=[ColumnOut(name=c.name, type=c.type, label=c.label) for c in out["columns"]],
        rows=out["rows"], context=out["context"])


@router.post("/reports/{key}/pdf", auth=authenticated)
def report_pdf(request, key: str, data: ReportRunIn):
    """Render a standard report to PDF (via its override-or-default template)."""
    perms = iam.permissions_for(request.auth.id)
    try:
        pdf = rep.render_report_pdf(key, data.model_dump(exclude_none=True), perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))
    response = HttpResponse(pdf, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{key}.pdf"'
    return response


@router.post("/reports/{key}/csv", auth=authenticated)
def report_csv(request, key: str, data: ReportRunIn):
    """A standard report's primary table as a CSV download."""
    out = _run_report(request, key, data)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([c.label for c in out["columns"]])
    for row in out["rows"]:
        writer.writerow([_csv_safe(row.get(c.name, "")) for c in out["columns"]])
    response = HttpResponse(buf.getvalue(), content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{key}.csv"'
    return response


# --- builder + saved reports -------------------------------------------------


class AggregationIn(Schema):
    column: str
    fn: str


class BuilderSpecIn(Schema):
    dataset: str
    columns: list[str] = []
    filters: dict[str, str] = {}
    date_from: str | None = None
    date_to: str | None = None
    group_by: str | None = None
    aggregations: list[AggregationIn] = []


class BuilderRunOut(Schema):
    columns: list[ColumnOut]
    rows: list[dict]


class SavedReportIn(Schema):
    name: str
    spec: BuilderSpecIn


class SavedReportPatch(Schema):
    name: str | None = None
    spec: BuilderSpecIn | None = None


class SavedReportOut(Schema):
    id: str
    name: str
    dataset_key: str
    spec: dict


def _spec_dict(spec: BuilderSpecIn) -> dict:
    return spec.model_dump(exclude_none=True)


def _cols_out(columns):
    return [ColumnOut(name=c.name, type=c.type, label=c.label) for c in columns]


def _run_builder(request, spec: dict):
    perms = iam.permissions_for(request.auth.id)
    try:
        return bld.run_builder(spec, perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))


def _csv_response(columns, rows, filename: str) -> HttpResponse:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([c.label for c in columns])
    for row in rows:
        writer.writerow([_csv_safe(row.get(c.name, "")) for c in columns])
    response = HttpResponse(buf.getvalue(), content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


@router.post("/builder/run", auth=authenticated, response=BuilderRunOut)
def builder_run(request, data: BuilderSpecIn):
    """Run an ad-hoc builder spec → columns/rows. The dataset permission is enforced."""
    columns, rows = _run_builder(request, _spec_dict(data))
    return BuilderRunOut(columns=_cols_out(columns), rows=rows)


@router.post("/builder/export", auth=authenticated)
def builder_export(request, data: BuilderSpecIn):
    columns, rows = _run_builder(request, _spec_dict(data))
    return _csv_response(columns, rows, f"{data.dataset}.csv")


def _saved_out(r) -> SavedReportOut:
    return SavedReportOut(id=str(r.id), name=r.name, dataset_key=r.dataset_key, spec=r.spec)


@router.get("/saved-reports", auth=authenticated, response=list[SavedReportOut])
def list_saved_reports(request):
    perms = iam.permissions_for(request.auth.id)
    return [_saved_out(r) for r in bld.list_saved_reports(perms)]


@router.post("/saved-reports", auth=authenticated, response={201: SavedReportOut})
def create_saved_report(request, data: SavedReportIn):
    perms = iam.permissions_for(request.auth.id)
    try:
        r = bld.create_saved_report(data.name, _spec_dict(data.spec), perms=perms, actor_id=request.auth.id)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))
    return Status(201, _saved_out(r))


@router.patch("/saved-reports/{report_id}", auth=authenticated, response=SavedReportOut)
def update_saved_report(request, report_id: UUID, data: SavedReportPatch):
    perms = iam.permissions_for(request.auth.id)
    changes = {}
    if data.name is not None:
        changes["name"] = data.name
    if data.spec is not None:
        changes["spec"] = _spec_dict(data.spec)
    try:
        return _saved_out(bld.update_saved_report(report_id, changes, perms=perms))
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))


@router.delete("/saved-reports/{report_id}", auth=authenticated, response={204: None})
def delete_saved_report(request, report_id: UUID):
    perms = iam.permissions_for(request.auth.id)
    try:
        bld.delete_saved_report(report_id, perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))
    return Status(204, None)


@router.post("/saved-reports/{report_id}/run", auth=authenticated, response=BuilderRunOut)
def run_saved_report(request, report_id: UUID):
    perms = iam.permissions_for(request.auth.id)
    try:
        columns, rows = bld.run_saved_report(report_id, perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))
    return BuilderRunOut(columns=_cols_out(columns), rows=rows)


@router.post("/saved-reports/{report_id}/export", auth=authenticated)
def export_saved_report(request, report_id: UUID):
    perms = iam.permissions_for(request.auth.id)
    try:
        columns, rows = bld.run_saved_report(report_id, perms=perms)
    except ReportingError as exc:
        raise HttpError(exc.status, str(exc))
    return _csv_response(columns, rows, "report.csv")
