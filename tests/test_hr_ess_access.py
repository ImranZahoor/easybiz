from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam.models import Role, RolePermission, UserRole
from easybiz.core.users import service as users
from tests.test_hr_positions_api import _add_user, _get, _setup


def test_config_reads_require_hr_config_read(synced, provision):
    tenant, _owner = _setup(provision, "hress1")
    _user, token = _add_user(tenant, "emp@hress1.test", ["hr_employee"])
    for path in ("/api/hr/leave-types", "/api/hr/calendars", "/api/hr/custom-fields"):
        assert _get(path, token, slug="hress1").status_code == 200, path
    assert _get("/api/hr/employees", token, slug="hress1").status_code == 403


def test_config_reads_denied_without_hr_config_read(synced, provision):
    tenant, _owner = _setup(provision, "hress2")
    with tenant_context(tenant):
        role = Role.objects.create(name="dir_only")
        RolePermission.objects.create(role=role, permission="hr.employee.read")
        u = users.create_user("dir@hress2.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=u.id, role=role)
        token = encode_tenant_token(u.id, tenant.schema_name)
    assert _get("/api/hr/leave-types", token, slug="hress2").status_code == 403
