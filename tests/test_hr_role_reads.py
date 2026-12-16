import importlib

from django.apps import apps as django_apps
from django_tenants.utils import tenant_context

from easybiz.core.iam.models import Role, RolePermission
from tests.test_hr_positions_api import _setup

_mig = importlib.import_module("easybiz.modules.hr.migrations.0019_hr_role_reads")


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


def test_hr_roles_keep_descriptions(synced, provision):
    tenant, _owner = _setup(provision, "hrrr2")
    with tenant_context(tenant):
        assert Role.objects.get(name="hr_admin").description
        assert Role.objects.get(name="hr_manager").description
        assert Role.objects.get(name="hr_employee").description


def test_custom_role_with_employee_read_keeps_config_read(synced, provision):
    tenant, _owner = _setup(provision, "hrrr3")
    with tenant_context(tenant):
        role = Role.objects.create(name="dir_viewer")
        RolePermission.objects.create(role=role, permission="hr.employee.read")
        _mig.grant(django_apps, None)
        perms = set(RolePermission.objects.filter(role=role).values_list("permission", flat=True))
    assert "hr.config.read" in perms
