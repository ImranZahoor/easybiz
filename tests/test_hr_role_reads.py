from django_tenants.utils import tenant_context

from easybiz.core.iam.models import Role, RolePermission
from tests.test_hr_positions_api import _setup


def _perms(role_name):
    role = Role.objects.get(name=role_name)
    return set(RolePermission.objects.filter(role=role).values_list("permission", flat=True))


def test_hr_roles_have_config_and_core_reads(synced, provision):
    tenant, _owner = _setup(provision, "hrrr1")
    with tenant_context(tenant):
        admin = _perms("hr_admin")
        manager = _perms("hr_manager")
        employee = _perms("hr_employee")
    assert {"core.org.read", "core.user.read"} <= admin
    assert {"core.org.read", "core.user.read"} <= manager
    assert "hr.config.read" in employee
