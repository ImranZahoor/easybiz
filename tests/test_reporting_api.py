from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.users import service as users
from tests.test_hr_positions_api import _setup  # provisions hr tenant + owner token


def _add_user(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
    return encode_tenant_token(u.id, tenant.schema_name)


def _get(path, token, slug): return Client().get(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")
def _put(path, token, body, slug): return Client().put(path, data=body, content_type="application/json", HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")
def _delete(path, token, slug): return Client().delete(path, HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def _setup_payroll(provision, slug):
    """An hr+payroll tenant so the payslip document type is registered; returns owner token."""
    tenant = provision(slug=slug, modules=("hr", "payroll"))
    token = (
        Client().post("/api/auth/login", data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                      content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]
    )
    return tenant, token


def test_list_includes_payslip_type(synced, provision):
    _, owner = _setup_payroll(provision, "rt1")
    rows = _get("/api/core/reporting/document-templates", owner, "rt1").json()
    payslip = next(r for r in rows if r["key"] == "payslip")
    assert payslip["label"] == "Payslip"
    assert payslip["body"] is None  # no override yet
    assert "net" in payslip["variables"]


def test_put_delete_override_roundtrip(synced, provision):
    _, owner = _setup_payroll(provision, "rt2")
    put = _put("/api/core/reporting/document-templates/payslip", owner, {"body": "<p>{{ net }}</p>"}, "rt2")
    assert put.status_code == 200 and put.json()["body"] == "<p>{{ net }}</p>"
    assert _get("/api/core/reporting/document-templates", owner, "rt2").json()
    rows = _get("/api/core/reporting/document-templates", owner, "rt2").json()
    assert next(r for r in rows if r["key"] == "payslip")["body"] == "<p>{{ net }}</p>"
    dele = _delete("/api/core/reporting/document-templates/payslip", owner, "rt2")
    assert dele.status_code == 200 and dele.json()["body"] is None


def test_put_bad_template_is_422_and_not_saved(synced, provision):
    _, owner = _setup_payroll(provision, "rt3")
    r = _put("/api/core/reporting/document-templates/payslip", owner, {"body": "{% if %}broken"}, "rt3")
    assert r.status_code == 422
    rows = _get("/api/core/reporting/document-templates", owner, "rt3").json()
    assert next(x for x in rows if x["key"] == "payslip")["body"] is None  # unchanged


def test_put_unknown_key_is_404(synced, provision):
    _, owner = _setup_payroll(provision, "rt4")
    r = _put("/api/core/reporting/document-templates/nope", owner, {"body": "x"}, "rt4")
    assert r.status_code == 404


def test_preview_returns_pdf(synced, provision):
    _, owner = _setup_payroll(provision, "rt5")
    r = _get("/api/core/reporting/document-templates/payslip/preview", owner, "rt5")
    assert r.status_code == 200 and r["Content-Type"] == "application/pdf"
    assert r.content.startswith(b"%PDF")


def test_manage_required_to_write(synced, provision):
    tenant, _ = _setup_payroll(provision, "rt6")
    reader = _add_user(tenant, "r@rt6.test", ["hr_manager"])  # no core.settings.manage
    assert _get("/api/core/reporting/document-templates", reader, "rt6").status_code in (200, 403)
    w = _put("/api/core/reporting/document-templates/payslip", reader, {"body": "<p>x</p>"}, "rt6")
    assert w.status_code == 403


# --- datasets ----------------------------------------------------------------


def _post(path, token, body, slug):
    return Client().post(path, data=body, content_type="application/json",
                         HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")


def test_list_datasets_includes_registered(synced, provision):
    _, owner = _setup_payroll(provision, "rdsa")
    rows = _get("/api/core/reporting/datasets", owner, "rdsa").json()
    keys = {r["key"] for r in rows}
    assert {"hr.employees", "payroll.payslips"} <= keys
    emp = next(r for r in rows if r["key"] == "hr.employees")
    assert "status" in emp["filterable"] and emp["date_column"] == "hire_date"


def test_run_dataset_returns_rows(synced, provision):
    tenant, owner = _setup_payroll(provision, "rdsb")
    with tenant_context(tenant):
        from datetime import date
        from easybiz.modules.hr.models import Employee
        Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1), status="active")
    r = _post("/api/core/reporting/datasets/hr.employees/run", owner, {"filters": {"status": "active"}}, "rdsb")
    assert r.status_code == 200
    body = r.json()
    assert [c["name"] for c in body["columns"]][:2] == ["employee_no", "name"]
    assert body["rows"][0]["name"] == "Ada L"


def test_run_dataset_forbidden_without_permission(synced, provision):
    tenant, _ = _setup_payroll(provision, "rdsc")
    tok = _add_user(tenant, "u@rdsc.test", [])  # no hr.employee.read
    r = _post("/api/core/reporting/datasets/hr.employees/run", tok, {}, "rdsc")
    assert r.status_code == 403


def test_run_dataset_bad_filter_422_and_unknown_404(synced, provision):
    _, owner = _setup_payroll(provision, "rdsd")
    assert _post("/api/core/reporting/datasets/hr.employees/run", owner, {"filters": {"name": "x"}}, "rdsd").status_code == 422
    assert _post("/api/core/reporting/datasets/nope/run", owner, {}, "rdsd").status_code == 404


def test_export_dataset_csv(synced, provision):
    tenant, owner = _setup_payroll(provision, "rdse")
    with tenant_context(tenant):
        from datetime import date
        from easybiz.modules.hr.models import Employee
        Employee.objects.create(employee_no="E1", first_name='Ada, "the first"', last_name="L", hire_date=date(2024, 1, 1))
    r = _post("/api/core/reporting/datasets/hr.employees/export", owner, {}, "rdse")
    assert r.status_code == 200 and r["Content-Type"] == "text/csv"
    text = r.content.decode()
    assert text.splitlines()[0].startswith("Employee no,Name")
    assert '"Ada, ""the first"" L"' in text  # comma + quotes correctly CSV-quoted


def test_run_dataset_bad_date_is_422(synced, provision):
    _, owner = _setup_payroll(provision, "rdsf")
    r = _post("/api/core/reporting/datasets/hr.employees/run", owner, {"date_from": "not-a-date"}, "rdsf")
    assert r.status_code == 422


def test_export_neutralizes_formula_injection(synced, provision):
    tenant, owner = _setup_payroll(provision, "rdsg")
    with tenant_context(tenant):
        from datetime import date
        from easybiz.modules.hr.models import Employee
        Employee.objects.create(employee_no="E1", first_name="=cmd|calc", last_name="X", hire_date=date(2024, 1, 1))
    r = _post("/api/core/reporting/datasets/hr.employees/export", owner, {}, "rdsg")
    text = r.content.decode()
    assert "'=cmd|calc X" in text  # leading = neutralised with a quote


# --- standard reports --------------------------------------------------------


def test_list_reports_includes_registered(synced, provision):
    _, owner = _setup_payroll(provision, "rra")
    rows = _get("/api/core/reporting/reports", owner, "rra").json()
    keys = {r["key"] for r in rows}
    assert {"payroll.register", "payroll.cost_by_department", "hr.headcount", "hr.turnover_tenure"} <= keys


def test_run_report_and_pdf_and_csv(synced, provision):
    tenant, owner = _setup_payroll(provision, "rrb")
    with tenant_context(tenant):
        from datetime import date
        from decimal import Decimal
        from easybiz.modules.hr.models import Employee
        from easybiz.modules.payroll.models import PayGroup, PayRun, Payslip
        e = Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1))
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        run = PayRun.objects.create(pay_group=pg, period_start=date(2025, 7, 1), period_end=date(2025, 7, 31), number="PR-1", status="approved")
        Payslip.objects.create(employee_id=e.id, pay_group=pg, pay_run=run, period_start=date(2025, 7, 1), period_end=date(2025, 7, 31),
                               number="PS-1", currency="PKR", gross=Decimal("100000"), total_deductions=Decimal("500"), net=Decimal("99500"), status="paid")
    body = {"date_from": "2025-07-01", "date_to": "2025-07-31"}
    run = _post("/api/core/reporting/reports/payroll.register/run", owner, body, "rrb")
    assert run.status_code == 200 and run.json()["context"]["total_net"] == "99,500.00"
    pdf = _post("/api/core/reporting/reports/payroll.register/pdf", owner, body, "rrb")
    assert pdf.status_code == 200 and pdf["Content-Type"] == "application/pdf" and pdf.content.startswith(b"%PDF")
    csv_r = _post("/api/core/reporting/reports/payroll.register/csv", owner, body, "rrb")
    assert csv_r.status_code == 200 and csv_r["Content-Type"] == "text/csv"
    assert csv_r.content.decode().splitlines()[0].startswith("Employee no,Name")


def test_report_forbidden_404_422(synced, provision):
    tenant, owner = _setup_payroll(provision, "rrc")
    tok = _add_user(tenant, "u@rrc.test", [])  # no payslip read
    assert _post("/api/core/reporting/reports/payroll.register/run", tok, {}, "rrc").status_code == 403
    assert _post("/api/core/reporting/reports/nope/run", owner, {}, "rrc").status_code == 404
    assert _post("/api/core/reporting/reports/payroll.register/run", owner, {"date_from": "bad"}, "rrc").status_code == 422


# --- builder + saved reports -------------------------------------------------


def test_builder_run_and_group(synced, provision):
    tenant, owner = _setup_payroll(provision, "rba")
    with tenant_context(tenant):
        from datetime import date
        from easybiz.modules.hr.models import Employee
        from easybiz.core.org import service as org
        u = org.create_unit("Platform", kind="department")
        Employee.objects.create(employee_no="E1", first_name="A", last_name="A", hire_date=date(2024, 1, 1), org_unit_id=u.id, status="active")
        Employee.objects.create(employee_no="E2", first_name="B", last_name="B", hire_date=date(2024, 1, 1), org_unit_id=u.id, status="active")
    spec = {"dataset": "hr.employees", "columns": ["department"], "group_by": "department",
            "aggregations": []}
    r = _post("/api/core/reporting/builder/run", owner, spec, "rba")
    assert r.status_code == 200
    rows = r.json()["rows"]
    assert any(x["department"] == "Platform" and x["count"] == 2 for x in rows)


def test_builder_run_forbidden(synced, provision):
    tenant, _ = _setup_payroll(provision, "rbb")
    tok = _add_user(tenant, "u@rbb.test", [])  # no hr.employee.read
    r = _post("/api/core/reporting/builder/run", tok, {"dataset": "hr.employees", "columns": ["name"]}, "rbb")
    assert r.status_code == 403


def test_saved_report_crud_and_run(synced, provision):
    tenant, owner = _setup_payroll(provision, "rbc")
    with tenant_context(tenant):
        from datetime import date
        from easybiz.modules.hr.models import Employee
        Employee.objects.create(employee_no="E1", first_name="Ada", last_name="L", hire_date=date(2024, 1, 1))
    created = _post("/api/core/reporting/saved-reports", owner,
                    {"name": "Directory", "spec": {"dataset": "hr.employees", "columns": ["employee_no", "name"]}}, "rbc")
    assert created.status_code == 201
    rid = created.json()["id"]
    listed = _get("/api/core/reporting/saved-reports", owner, "rbc").json()
    assert any(r["id"] == rid and r["name"] == "Directory" for r in listed)
    run = _post(f"/api/core/reporting/saved-reports/{rid}/run", owner, {}, "rbc")
    assert run.status_code == 200 and run.json()["rows"][0]["name"] == "Ada L"
    csv_r = _post(f"/api/core/reporting/saved-reports/{rid}/export", owner, {}, "rbc")
    assert csv_r.status_code == 200 and csv_r["Content-Type"] == "text/csv"
    dele = Client().delete(f"/api/core/reporting/saved-reports/{rid}", HTTP_HOST="rbc.localhost", HTTP_AUTHORIZATION=f"Bearer {owner}")
    assert dele.status_code == 204


def test_saved_report_run_requires_dataset_perm(synced, provision):
    tenant, owner = _setup_payroll(provision, "rbd")
    created = _post("/api/core/reporting/saved-reports", owner,
                    {"name": "Dir", "spec": {"dataset": "hr.employees", "columns": ["name"]}}, "rbd")
    rid = created.json()["id"]
    tok = _add_user(tenant, "u@rbd.test", [])  # no hr.employee.read
    r = _post(f"/api/core/reporting/saved-reports/{rid}/run", tok, {}, "rbd")
    assert r.status_code == 403
