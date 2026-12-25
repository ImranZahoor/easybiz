import uuid
from datetime import date

from django_tenants.utils import tenant_context

from easybiz.modules.attendance import commands, queries
from easybiz.modules.attendance.models import (
    DepartmentOvertimePolicy,
    EmployeeOvertimePolicy,
    GradeOvertimePolicy,
)
from easybiz.modules.hr.models import Employee, Position


def test_employee_override_wins_over_department(synced, provision):
    tenant = provision(slug="oe1", modules=("hr", "attendance"))
    with tenant_context(tenant):
        org = uuid.uuid4()
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), org_unit_id=org)
        DepartmentOvertimePolicy.objects.create(org_unit_id=org, eligible=False)
        EmployeeOvertimePolicy.objects.create(employee_id=emp.id, eligible=True)
        assert queries.overtime_eligible(emp.id) is True


def test_department_flag_applies_without_override(synced, provision):
    tenant = provision(slug="oe2", modules=("hr", "attendance"))
    with tenant_context(tenant):
        org = uuid.uuid4()
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), org_unit_id=org)
        commands.set_department_overtime(org, True)
        assert queries.overtime_eligible(emp.id) is True


def test_default_not_eligible(synced, provision):
    tenant = provision(slug="oe3", modules=("hr", "attendance"))
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X", hire_date=date(2020, 1, 1))
        assert queries.overtime_eligible(emp.id) is False


def test_grade_sits_between_employee_and_department(synced, provision):
    tenant = provision(slug="oe5", modules=("hr", "attendance"))
    with tenant_context(tenant):
        org = uuid.uuid4()
        from easybiz.modules.hr.models import Grade
        pos = Position.objects.create(title="Manager", grade=Grade.objects.create(code="manager", name="Manager"))
        emp = Employee.objects.create(employee_no="M1", first_name="M", last_name="G",
                                      hire_date=date(2020, 1, 1), org_unit_id=org, position=pos)
        DepartmentOvertimePolicy.objects.create(org_unit_id=org, eligible=True)   # dept says yes
        GradeOvertimePolicy.objects.create(grade="manager", eligible=False)       # grade says no → wins over dept
        assert queries.overtime_eligible(emp.id) is False
        EmployeeOvertimePolicy.objects.create(employee_id=emp.id, eligible=True)  # employee override wins over grade
        assert queries.overtime_eligible(emp.id) is True


def test_set_overtime_policy_set_and_clear(synced, provision):
    tenant = provision(slug="oe6", modules=("hr", "attendance"))
    with tenant_context(tenant):
        commands.set_overtime_policy("grade", "worker", True)
        assert [g["key"] for g in queries.overtime_policies()["grades"]] == ["worker"]
        commands.set_overtime_policy("grade", "worker", None)  # clear → inherit
        assert queries.overtime_policies()["grades"] == []


def test_standalone_uses_employee_flag_only(synced, provision):
    tenant = provision(slug="oe4", modules=("attendance",))  # no EmployeeProvider
    with tenant_context(tenant):
        emp = uuid.uuid4()
        assert queries.overtime_eligible(emp) is False
        commands.set_employee_overtime(emp, True)
        assert queries.overtime_eligible(emp) is True
