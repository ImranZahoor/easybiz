import uuid

import pytest
from django.db import IntegrityError, transaction
from django_tenants.utils import tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.iam.models import Role, RolePermission
from easybiz.modules.attendance.enums import OvertimeStatus
from easybiz.modules.attendance.models import (
    AttendanceDay,
    DepartmentOvertimePolicy,
    EmployeeOvertimePolicy,
)


def test_attendance_day_overtime_fields_default(synced, provision):
    tenant = provision(slug="ots1", modules=("attendance",))
    with tenant_context(tenant):
        from datetime import date
        d = AttendanceDay.objects.create(employee_id=uuid.uuid4(), work_date=date(2026, 11, 2))
        assert d.overtime_status == OvertimeStatus.NONE
        assert d.approved_overtime_minutes == 0 and d.decided_overtime_minutes == 0 and d.approved_by is None


def test_policy_tables_unique(synced, provision):
    tenant = provision(slug="ots2", modules=("attendance",))
    with tenant_context(tenant):
        org = uuid.uuid4()
        DepartmentOvertimePolicy.objects.create(org_unit_id=org, eligible=True)
        with pytest.raises(IntegrityError):
            with transaction.atomic():
                DepartmentOvertimePolicy.objects.create(org_unit_id=org, eligible=False)


def test_overtime_perms_granted_to_admin(synced, provision):
    tenant = provision(slug="ots3", modules=("attendance",))
    with tenant_context(tenant):
        role = Role.objects.get(name="attendance_admin")
        perms = set(RolePermission.objects.filter(role=role).values_list("permission", flat=True))
        assert {"attendance.overtime.read", "attendance.overtime.approve", "attendance.overtime.manage"} <= perms
