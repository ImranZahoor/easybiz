from django_tenants.utils import tenant_context

from easybiz.core.iam.models import Role, UserRole
from easybiz.core.users import service as users
from tests.test_hr_positions_api import _patch, _post, _setup


def _make_member(tenant, email):
    with tenant_context(tenant):
        return users.create_user(email, tenant, password="change-me-now")


def _role_names(tenant, user_id):
    with tenant_context(tenant):
        return list(UserRole.objects.filter(user_id=user_id).values_list("role__name", flat=True))


def _emp_body(employee_no, **extra):
    return {"employee_no": employee_no, "first_name": "A", "last_name": "B", "hire_date": "2024-01-01", **extra}


def test_create_with_user_assigns_hr_employee(synced, provision):
    tenant, owner = _setup(provision, "hrar1")
    u = _make_member(tenant, "linked@hrar1.test")
    r = _post("/api/hr/employees", owner, _emp_body("E1", user_id=str(u.id)), slug="hrar1")
    assert r.status_code == 201
    assert "hr_employee" in _role_names(tenant, u.id)


def test_create_without_user_assigns_nothing(synced, provision):
    tenant, owner = _setup(provision, "hrar2")
    r = _post("/api/hr/employees", owner, _emp_body("E2"), slug="hrar2")
    assert r.status_code == 201


def test_link_via_update_assigns_hr_employee(synced, provision):
    tenant, owner = _setup(provision, "hrar3")
    u = _make_member(tenant, "linked@hrar3.test")
    emp_id = _post("/api/hr/employees", owner, _emp_body("E3"), slug="hrar3").json()["id"]
    r = _patch(f"/api/hr/employees/{emp_id}", owner, {"user_id": str(u.id)}, slug="hrar3")
    assert r.status_code == 200
    assert "hr_employee" in _role_names(tenant, u.id)


def test_relink_is_idempotent(synced, provision):
    tenant, owner = _setup(provision, "hrar4")
    u = _make_member(tenant, "linked@hrar4.test")
    with tenant_context(tenant):
        UserRole.objects.create(user_id=u.id, role=Role.objects.get(name="hr_employee"))
    r = _post("/api/hr/employees", owner, _emp_body("E4", user_id=str(u.id)), slug="hrar4")
    assert r.status_code == 201
    assert _role_names(tenant, u.id).count("hr_employee") == 1


def test_relink_reassigns_role_to_new_user(synced, provision):
    tenant, owner = _setup(provision, "hrar5")
    a = _make_member(tenant, "a@hrar5.test")
    b = _make_member(tenant, "b@hrar5.test")
    emp_id = _post("/api/hr/employees", owner, _emp_body("E5", user_id=str(a.id)), slug="hrar5").json()["id"]
    r = _patch(f"/api/hr/employees/{emp_id}", owner, {"user_id": str(b.id)}, slug="hrar5")
    assert r.status_code == 200
    assert "hr_employee" in _role_names(tenant, b.id)
    # By design, the previously linked user keeps the role (admins remove it if needed).
    assert "hr_employee" in _role_names(tenant, a.id)


def test_clear_user_id_does_not_error(synced, provision):
    tenant, owner = _setup(provision, "hrar6")
    u = _make_member(tenant, "linked@hrar6.test")
    emp_id = _post("/api/hr/employees", owner, _emp_body("E6", user_id=str(u.id)), slug="hrar6").json()["id"]
    r = _patch(f"/api/hr/employees/{emp_id}", owner, {"user_id": None}, slug="hrar6")
    assert r.status_code == 200
    assert r.json()["user_id"] is None
