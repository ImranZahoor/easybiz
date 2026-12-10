import datetime

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities


def _mk(org_unit_id=None, **over):
    from easybiz.modules.hr.models import Employee

    body = {
        "employee_no": "E-001",
        "first_name": "Ada",
        "last_name": "Lovelace",
        "hire_date": datetime.date(2026, 1, 15),
        "org_unit_id": org_unit_id,
    }
    body.update(over)
    return Employee.objects.create(**body)


def test_provider_registered_when_hr_enabled(synced, provision):
    tenant = provision("hrp1", modules=("hr",))
    with tenant_context(tenant):
        provider = capabilities.get(EmployeeProvider)
        assert provider is not None
        assert hasattr(provider, "get") and hasattr(provider, "find_by_user")


def test_get_and_find_by_user_return_employee_info(synced, provision):
    tenant = provision("hrp2", modules=("hr",))
    with tenant_context(tenant):
        employee = _mk(employee_no="E-100", user_id="11111111-1111-1111-1111-111111111111")
        provider = capabilities.get(EmployeeProvider)

        info = provider.get(employee.id)
        assert info.id == employee.id
        assert info.number == "E-100"
        assert info.full_name == "Ada Lovelace"
        assert info.status == "active"
        assert info.hire_date == datetime.date(2026, 1, 15)
        assert info.termination_date is None

        by_user = provider.find_by_user(employee.user_id)
        assert by_user.id == employee.id

        assert provider.get("99999999-9999-9999-9999-999999999999") is None
        assert provider.find_by_user("22222222-2222-2222-2222-222222222222") is None


def test_list_active_excludes_terminated_on_or_before_on_date(synced, provision):
    tenant = provision("hrp3", modules=("hr",))
    with tenant_context(tenant):
        on = datetime.date(2026, 6, 1)
        active = _mk(employee_no="E-ACTIVE", first_name="Active", last_name="One")
        terminated_before = _mk(
            employee_no="E-BEFORE",
            first_name="Before",
            last_name="One",
            status="terminated",
            termination_date=datetime.date(2026, 5, 1),
        )
        terminated_on = _mk(
            employee_no="E-ON",
            first_name="On",
            last_name="One",
            status="terminated",
            termination_date=on,
        )
        terminated_after = _mk(
            employee_no="E-AFTER",
            first_name="After",
            last_name="One",
            status="terminated",
            termination_date=datetime.date(2026, 7, 1),
        )

        provider = capabilities.get(EmployeeProvider)
        result_ids = {info.id for info in provider.list_active(on)}

        assert active.id in result_ids
        assert terminated_after.id in result_ids
        assert terminated_before.id not in result_ids
        assert terminated_on.id not in result_ids


def test_list_active_filters_by_org_unit(synced, provision):
    tenant = provision("hrp4", modules=("hr",))
    with tenant_context(tenant):
        unit_a = "33333333-3333-3333-3333-333333333333"
        unit_b = "44444444-4444-4444-4444-444444444444"
        in_a = _mk(employee_no="E-A", org_unit_id=unit_a)
        in_b = _mk(employee_no="E-B", org_unit_id=unit_b)

        provider = capabilities.get(EmployeeProvider)
        result_ids = {info.id for info in provider.list_active(datetime.date(2026, 6, 1), org_unit_id=unit_a)}

        assert in_a.id in result_ids
        assert in_b.id not in result_ids


def test_capability_unavailable_when_hr_disabled(synced, provision):
    tenant = provision("hrp5", modules=())
    with tenant_context(tenant):
        assert capabilities.get(EmployeeProvider, optional=True) is None
        with pytest.raises(capabilities.CapabilityUnavailable):
            capabilities.get(EmployeeProvider)
