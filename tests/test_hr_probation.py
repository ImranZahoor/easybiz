from datetime import date, timedelta

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from tests.test_hr_positions_api import _add_user, _get, _post, _setup


def _employee_body(**over):
    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": "2026-01-15",
    }
    body.update(over)
    return body


def _mk_employee(owner, slug, no, **over):
    return _post(
        "/api/hr/employees", owner, _employee_body(employee_no=no, **over), slug=slug
    ).json()["id"]


def _set_probation_end(tenant, employee_id, value):
    with tenant_context(tenant):
        Employee.objects.filter(id=employee_id).update(probation_end=value)


def test_probation_ending_window(synced, provision):
    tenant, owner = _setup(provision, "hrpr1")
    today = date.today()

    in_20 = _mk_employee(owner, "hrpr1", "E-1")
    in_90 = _mk_employee(owner, "hrpr1", "E-2")
    no_probation = _mk_employee(owner, "hrpr1", "E-3")
    terminated = _mk_employee(owner, "hrpr1", "E-4")

    _set_probation_end(tenant, in_20, today + timedelta(days=20))
    _set_probation_end(tenant, in_90, today + timedelta(days=90))
    _set_probation_end(tenant, terminated, today + timedelta(days=10))

    _post(
        f"/api/hr/employees/{terminated}/terminate",
        owner,
        {"effective_date": today.isoformat()},
        slug="hrpr1",
    )

    r = _get("/api/hr/probation-ending?within_days=30", owner, slug="hrpr1")
    assert r.status_code == 200
    ids = {row["employee_id"] for row in r.json()}
    assert in_20 in ids
    assert in_90 not in ids
    assert no_probation not in ids
    assert terminated not in ids


def test_probation_ending_requires_employee_read_403(synced, provision):
    tenant, _ = _setup(provision, "hrpr2")
    _, tok = _add_user(tenant, "u@hrpr2.test", [])
    r = _get("/api/hr/probation-ending", tok, slug="hrpr2")
    assert r.status_code == 403
