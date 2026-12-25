import uuid
from datetime import date

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.errors import DomainError
from easybiz.core.kernel import capabilities
from easybiz.modules.attendance import queries as attendance
from easybiz.modules.attendance.models import GradeOvertimePolicy
from easybiz.modules.hr import commands, queries
from easybiz.modules.hr.models import Employee, Position

ACTOR = uuid.uuid4()


def test_create_grade_and_unique_code(synced, provision):
    tenant = provision(slug="gr1", modules=("hr",))
    with tenant_context(tenant):
        commands.create_grade("L6", "Level 6", level=6, actor_id=ACTOR)
        assert [g.code for g in queries.list_grades()] == ["L6"]
        with pytest.raises(DomainError):
            commands.create_grade("L6", "Dup", actor_id=ACTOR)


def test_grade_code_is_immutable(synced, provision):
    tenant = provision(slug="gr2", modules=("hr",))
    with tenant_context(tenant):
        g = commands.create_grade("L6", "Level 6", actor_id=ACTOR)
        commands.update_grade(g.id, {"name": "Senior", "level": 7}, actor_id=ACTOR)  # editable
        g.refresh_from_db()
        assert g.name == "Senior" and g.level == 7
        with pytest.raises(DomainError):
            commands.update_grade(g.id, {"code": "L7"}, actor_id=ACTOR)  # code change rejected


def test_position_grade_flows_to_employee_info(synced, provision):
    tenant = provision(slug="gr3", modules=("hr",))
    with tenant_context(tenant):
        g = commands.create_grade("L6", "Level 6", actor_id=ACTOR)
        pos = Position.objects.create(title="Engineer", grade=g)
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), position=pos)
        info = capabilities.get(EmployeeProvider).get(emp.id)
        assert info.grade == "L6"  # the code string, unchanged shape for consumers


def test_overtime_eligibility_keys_on_grade_code(synced, provision):
    tenant = provision(slug="gr4", modules=("hr", "attendance"))
    with tenant_context(tenant):
        g = commands.create_grade("worker", "Worker", actor_id=ACTOR)
        pos = Position.objects.create(title="Operator", grade=g)
        emp = Employee.objects.create(employee_no="E1", first_name="E", last_name="X",
                                      hire_date=date(2020, 1, 1), position=pos)
        assert attendance.overtime_eligible(emp.id) is False
        GradeOvertimePolicy.objects.create(grade="worker", eligible=True)
        assert attendance.overtime_eligible(emp.id) is True  # attendance keys on the grade code
