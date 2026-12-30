"""End-to-end piecework scenarios driven through the real HTTP API (routing, auth, serialization)
for every write, and through the real `compute_payslip` engine (what a pay run calls) for the pay
math. Not unit tests — each function is a realistic scenario exercised across the full stack.

In scope (what the module is designed to do): effective-dated per-operation rates, manual + idempotent
production logging, corrections via negative quantity, piece pay = Σ qty × rate-at-work_date injected as
a taxable earning, permission gating, tenant isolation, graceful absence of the module.

Deliberately OUT of scope (design: "Σ qty × rate-at-date"), and therefore NOT asserted here — these are
real piecework concerns a future slice would add, not bugs: minimum-wage make-up pay, overtime premium on
piece rate, rejected/rework units, group/team piecework, units-of-measure conversion.
"""
import uuid
from datetime import date
from decimal import Decimal

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.contracts import PieceworkProvider
from easybiz.core.iam import service as iam
from easybiz.core.kernel import capabilities
from easybiz.core.users import service as users
from easybiz.modules.payroll.engine import compute_payslip
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    SalaryStructure,
    StructureComponent,
)

PS, PE = date(2025, 7, 1), date(2025, 7, 31)
PW_PERMS = {"piecework.operation.manage", "piecework.production.read", "piecework.production.manage"}


# --- HTTP helpers: every write below goes over the real API, auth and all -----------------------
def _login(provision, slug):
    provision(slug=slug, modules=("hr", "payroll", "piecework"))
    return Client().post("/api/auth/login", data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw |= {"data": body, "content_type": "application/json"}
    return getattr(Client(), method)(path, **kw)


def _op(token, slug, code, name, rate, eff):
    return _req("post", "/api/piecework/operations", token, slug,
                {"code": code, "name": name, "rate": rate, "effective_from": eff})


def _prod(token, slug, emp, code, qty, work_date, source_key=None):
    body = {"employee_id": str(emp), "operation_code": code, "quantity": qty, "work_date": work_date}
    if source_key is not None:
        body["source_key"] = source_key
    return _req("post", "/api/piecework/production", token, slug, body)


# --- payroll setup ------------------------------------------------------------------------------
def _employee(tenant, no, basic="0"):
    """A worker with a pay group and a (possibly zero) fixed basic salary. A non-zero basic wires a
    real `basic` earning component on the structure so it forms gross the way a pay run produces it."""
    from easybiz.modules.hr.models import Employee
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no=no, first_name=no, last_name="W", hire_date=date(2020, 1, 1))
        pg, _ = PayGroup.objects.get_or_create(
            code="m", defaults=dict(name="M", frequency="monthly", proration="fixed_30",
                                    hours_per_day=Decimal("8"), rounding=Decimal("1")))
        s, created = SalaryStructure.objects.get_or_create(code="piece", defaults=dict(name="Piece", effective_from=date(2019, 1, 1)))
        if created and basic != "0":
            PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed",
                                        config={"amount": basic}, effective_from=date(2019, 1, 1))
            StructureComponent.objects.create(structure=s, component_code="basic", order=0)
        EmployeeSalary.objects.create(employee_id=emp.id, effective_from=date(2019, 1, 1), structure=s,
                                      pay_group=pg, basis="basic", amount=Decimal(basic))
        return emp, pg


def _piece_line(slip):
    line = slip.lines.filter(component_code="piecework").first()
    return line.amount if line else Decimal("0")


# ================================================================================================
# 1. Operation rate catalog — effective-dated versions, dup guard, immutable code
# ================================================================================================
def test_e2e_operation_catalog_lifecycle(synced, provision):
    t = _login(provision, "pwe1")
    assert _op(t, "pwe1", "stitch", "Stitch", "5.00", "2025-01-01").status_code == 201
    v2 = _op(t, "pwe1", "stitch", "Stitch", "7.00", "2025-06-01")  # a rate rise = a new version
    assert v2.status_code == 201
    listed = _req("get", "/api/piecework/operations", t, "pwe1").json()
    stitch = [o for o in listed if o["code"] == "stitch"]
    assert [o["rate"] for o in stitch] == ["7.0000", "5.0000"]  # newest-effective first
    assert _op(t, "pwe1", "stitch", "Stitch", "9.00", "2025-06-01").status_code == 409  # dup (code, date)
    patched = _req("patch", f"/api/piecework/operations/{v2.json()['id']}", t, "pwe1",
                   {"code": "other", "name": "Renamed", "rate": "8.00", "is_active": False})
    assert patched.status_code == 200
    assert patched.json()["code"] == "stitch"  # code immutable
    # (PATCH echoes the in-memory rate "8.00", list/get show the DB-normalized "8.0000" — compare values)
    assert patched.json()["name"] == "Renamed" and Decimal(patched.json()["rate"]) == Decimal("8") and patched.json()["is_active"] is False


# ================================================================================================
# 2. Production logging — idempotent ingest, filter, delete, 404
# ================================================================================================
def test_e2e_production_log_idempotent_and_delete(synced, provision):
    t = _login(provision, "pwe2")
    _op(t, "pwe2", "stitch", "Stitch", "5", "2025-01-01")
    emp = uuid.uuid4()
    first = _prod(t, "pwe2", emp, "stitch", "100", "2025-07-10", source_key="shift-42")
    assert first.status_code == 201
    replay = _prod(t, "pwe2", emp, "stitch", "100", "2025-07-10", source_key="shift-42")  # same key
    assert replay.status_code == 201 and replay.json()["id"] == first.json()["id"]  # idempotent, not doubled
    _prod(t, "pwe2", emp, "stitch", "40", "2025-07-11")  # a second, manual entry
    mine = _req("get", f"/api/piecework/production?employee_id={emp}", t, "pwe2").json()
    assert len(mine) == 2  # the replay did not create a third row
    assert _req("delete", f"/api/piecework/production/{first.json()['id']}", t, "pwe2").status_code == 204
    assert _req("delete", f"/api/piecework/production/{uuid.uuid4()}", t, "pwe2").status_code == 404


# ================================================================================================
# 3. Permission matrix — each endpoint gated by its own permission
# ================================================================================================
def test_e2e_permission_matrix(synced, provision):
    owner = _login(provision, "pwe3")
    from easybiz.core.tenancy.models import Tenant
    tenant = Tenant.objects.get(slug="pwe3")
    with tenant_context(tenant):
        none = users.create_user("none@pwe3.test", tenant, password="change-me-now")
        iam.set_user_roles(none.id, [])
        none_tok = encode_tenant_token(none.id, tenant.schema_name)
        iam.create_role(tenant, "pw_reader", ["piecework.production.read"], actor_perms=PW_PERMS)
        reader = users.create_user("reader@pwe3.test", tenant, password="change-me-now")
        iam.set_user_roles(reader.id, ["pw_reader"])
        reader_tok = encode_tenant_token(reader.id, tenant.schema_name)
    # owner: fully allowed
    assert _op(owner, "pwe3", "stitch", "Stitch", "5", "2025-01-01").status_code == 201
    # no role: 403 everywhere
    assert _req("get", "/api/piecework/operations", none_tok, "pwe3").status_code == 403
    assert _req("get", "/api/piecework/production", none_tok, "pwe3").status_code == 403
    assert _op(none_tok, "pwe3", "hem", "Hem", "3", "2025-01-01").status_code == 403
    assert _prod(none_tok, "pwe3", uuid.uuid4(), "stitch", "1", "2025-07-01").status_code == 403
    # read-only: can read, cannot write (distinct manage perms enforced)
    assert _req("get", "/api/piecework/operations", reader_tok, "pwe3").status_code == 200
    assert _op(reader_tok, "pwe3", "hem", "Hem", "3", "2025-01-01").status_code == 403  # needs operation.manage
    assert _prod(reader_tok, "pwe3", uuid.uuid4(), "stitch", "1", "2025-07-01").status_code == 403  # needs production.manage


# ================================================================================================
# 4. Corrections — a negative quantity nets off an over-log (void / adjustment)
# ================================================================================================
def test_e2e_negative_quantity_correction(synced, provision):
    t = _login(provision, "pwe4")
    tenant = _tenant("pwe4")
    _op(t, "pwe4", "stitch", "Stitch", "5", "2025-01-01")
    emp = uuid.uuid4()
    assert _prod(t, "pwe4", emp, "stitch", "100", "2025-07-10").status_code == 201
    assert _prod(t, "pwe4", emp, "stitch", "-30", "2025-07-10").status_code == 201  # correction: 30 over-counted
    with tenant_context(tenant):
        provider = capabilities.get(PieceworkProvider)
        assert provider.piece_pay(emp, PS, PE) == Decimal("350")  # (100 - 30) × 5


# ================================================================================================
# 5. Full-stack payroll — base salary + piece pay stack; piece is a taxable earning
# ================================================================================================
def test_e2e_salary_plus_piece_pay(synced, provision):
    t = _login(provision, "pwe5")
    tenant = _tenant("pwe5")
    emp, pg = _employee(tenant, "E1", basic="20000")
    _op(t, "pwe5", "stitch", "Stitch", "5", "2025-01-01")
    _prod(t, "pwe5", emp.id, "stitch", "100", "2025-07-10")  # 100 × 5 = 500
    with tenant_context(tenant):
        slip = compute_payslip(emp.id, pg, PS, PE)
        line = slip.lines.get(component_code="piecework")
        assert line.amount == Decimal("500") and line.taxable is True
        assert slip.gross == Decimal("20500")  # basic 20000 + piece 500


# ================================================================================================
# 6. Rate change mid-period — each entry paid at the rate effective on its own work_date
# ================================================================================================
def test_e2e_rate_change_mid_period(synced, provision):
    t = _login(provision, "pwe6")
    tenant = _tenant("pwe6")
    emp, pg = _employee(tenant, "E1")
    _op(t, "pwe6", "stitch", "Stitch", "5", "2025-07-01")
    _op(t, "pwe6", "stitch", "Stitch", "8", "2025-07-15")  # rate rise mid-month
    _prod(t, "pwe6", emp.id, "stitch", "10", "2025-07-10")  # @5 = 50
    _prod(t, "pwe6", emp.id, "stitch", "10", "2025-07-20")  # @8 = 80
    with tenant_context(tenant):
        assert _piece_line(compute_payslip(emp.id, pg, PS, PE)) == Decimal("130")


# ================================================================================================
# 7. Production before the first rate version contributes nothing (no silent guess)
# ================================================================================================
def test_e2e_production_before_first_rate_pays_zero(synced, provision):
    t = _login(provision, "pwe7")
    tenant = _tenant("pwe7")
    emp, pg = _employee(tenant, "E1")
    _op(t, "pwe7", "stitch", "Stitch", "5", "2025-07-15")
    _prod(t, "pwe7", emp.id, "stitch", "10", "2025-07-05")  # dated before any rate → 0
    with tenant_context(tenant):
        slip = compute_payslip(emp.id, pg, PS, PE)
        assert _piece_line(slip) == Decimal("0") and slip.gross == Decimal("0")


# ================================================================================================
# 8. Retiring an operation does not zero already-logged work
# ================================================================================================
def test_e2e_retired_operation_still_pays(synced, provision):
    t = _login(provision, "pwe8")
    tenant = _tenant("pwe8")
    emp, pg = _employee(tenant, "E1")
    op_id = _op(t, "pwe8", "stitch", "Stitch", "5", "2025-01-01").json()["id"]
    _prod(t, "pwe8", emp.id, "stitch", "100", "2025-07-10")
    _req("patch", f"/api/piecework/operations/{op_id}", t, "pwe8", {"is_active": False})  # retire
    with tenant_context(tenant):
        assert _piece_line(compute_payslip(emp.id, pg, PS, PE)) == Decimal("500")


# ================================================================================================
# 9. Period window is inclusive of both ends; work outside the period is excluded
# ================================================================================================
def test_e2e_period_window_boundaries(synced, provision):
    t = _login(provision, "pwe9")
    tenant = _tenant("pwe9")
    emp, pg = _employee(tenant, "E1")
    _op(t, "pwe9", "stitch", "Stitch", "5", "2025-01-01")
    _prod(t, "pwe9", emp.id, "stitch", "10", "2025-07-01")   # on PS — included
    _prod(t, "pwe9", emp.id, "stitch", "10", "2025-07-31")   # on PE — included
    _prod(t, "pwe9", emp.id, "stitch", "10", "2025-08-01")   # after PE — excluded
    with tenant_context(tenant):
        assert _piece_line(compute_payslip(emp.id, pg, PS, PE)) == Decimal("100")  # (10 + 10) × 5


# ================================================================================================
# 10. Multiple operations summed, and employees are isolated from each other
# ================================================================================================
def test_e2e_multiple_operations_and_employee_isolation(synced, provision):
    t = _login(provision, "pwe10")
    tenant = _tenant("pwe10")
    e1, pg = _employee(tenant, "E1")
    e2, _ = _employee(tenant, "E2")
    _op(t, "pwe10", "stitch", "Stitch", "5", "2025-01-01")
    _op(t, "pwe10", "hem", "Hem", "3", "2025-01-01")
    _prod(t, "pwe10", e1.id, "stitch", "100", "2025-07-10")  # 500
    _prod(t, "pwe10", e1.id, "hem", "50", "2025-07-11")      # 150
    _prod(t, "pwe10", e2.id, "stitch", "10", "2025-07-10")   # 50 — must not leak into E1
    with tenant_context(tenant):
        assert _piece_line(compute_payslip(e1.id, pg, PS, PE)) == Decimal("650")  # 500 + 150
        assert _piece_line(compute_payslip(e2.id, pg, PS, PE)) == Decimal("50")


def _tenant(slug):
    from easybiz.core.tenancy.models import Tenant
    return Tenant.objects.get(slug=slug)
