import uuid
from datetime import date

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import commands
from easybiz.modules.attendance.enums import OvertimeStatus
from easybiz.modules.attendance.models import AttendanceDay
from easybiz.modules.hr.models import Employee

DAY = date(2026, 11, 2)
APPROVE_PERM = {"attendance.overtime.approve"}


def _pending_day(emp_id, minutes=120):
    return AttendanceDay.objects.create(
        employee_id=emp_id, work_date=DAY, overtime_minutes=minutes,
        overtime_status=OvertimeStatus.PENDING.value)


def test_manager_approves_report_day(synced, provision):
    tenant = provision(slug="oa1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        mgr_user = uuid.uuid4()
        mgr = Employee.objects.create(employee_no="M1", first_name="M", last_name="G",
                                      hire_date=date(2020, 1, 1), user_id=mgr_user)
        rpt = Employee.objects.create(employee_no="R1", first_name="R", last_name="P",
                                      hire_date=date(2020, 1, 1), user_id=uuid.uuid4(), manager_id=mgr.id)
        day = _pending_day(rpt.id)
        acted = commands.approve_overtime([day.id], actor_id=mgr_user, actor_perms=set())
        assert [d.id for d in acted] == [day.id]
        day.refresh_from_db()
        assert day.overtime_status == OvertimeStatus.APPROVED
        assert day.approved_overtime_minutes == 120
        assert day.decided_overtime_minutes == 120
        assert day.approved_by == mgr_user


def test_role_holder_approves_without_manager_link(synced, provision):
    tenant = provision(slug="oa2", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), user_id=uuid.uuid4())
        day = _pending_day(emp.id)
        acted = commands.approve_overtime([day.id], actor_id=uuid.uuid4(), actor_perms=APPROVE_PERM)
        assert len(acted) == 1
        day.refresh_from_db()
        assert day.overtime_status == OvertimeStatus.APPROVED


def test_unauthorized_actor_is_skipped(synced, provision):
    tenant = provision(slug="oa3", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), user_id=uuid.uuid4())
        day = _pending_day(emp.id)
        acted = commands.approve_overtime([day.id], actor_id=uuid.uuid4(), actor_perms=set())
        assert acted == []
        day.refresh_from_db()
        assert day.overtime_status == OvertimeStatus.PENDING  # untouched


def test_non_pending_day_not_acted(synced, provision):
    tenant = provision(slug="oa4", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), user_id=uuid.uuid4())
        day = AttendanceDay.objects.create(employee_id=emp.id, work_date=DAY, overtime_minutes=0,
                                           overtime_status=OvertimeStatus.NONE.value)
        acted = commands.approve_overtime([day.id], actor_id=uuid.uuid4(), actor_perms=APPROVE_PERM)
        assert acted == []
        day.refresh_from_db()
        assert day.overtime_status == OvertimeStatus.NONE


def test_reject_zeroes_approved_and_snapshots(synced, provision):
    tenant = provision(slug="oa5", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), user_id=uuid.uuid4())
        day = _pending_day(emp.id)
        acted = commands.reject_overtime([day.id], actor_id=uuid.uuid4(), actor_perms=APPROVE_PERM)
        assert len(acted) == 1
        day.refresh_from_db()
        assert day.overtime_status == OvertimeStatus.REJECTED
        assert day.approved_overtime_minutes == 0
        assert day.decided_overtime_minutes == 120
