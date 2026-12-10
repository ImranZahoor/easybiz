from uuid import UUID

from ninja import Router
from ninja.errors import HttpError
from ninja.responses import Status

from easybiz.core.api.refs import label_users
from easybiz.core.api.security import authenticated, perm
from easybiz.modules.hr import commands, queries
from easybiz.modules.hr.types import (
    CreateEmployeeParams,
    EmployeeIn,
    EmployeeOut,
    EmployeePatch,
    PositionIn,
    PositionOut,
    PositionPatch,
)

router = Router()


def _labels_for(employees) -> dict[str, str]:
    """Labels across a batch: `user_id` from core users, `manager_id` from employee rows."""
    labels = label_users({e.user_id for e in employees if e.user_id})
    labels.update(queries.employee_labels({e.manager_id for e in employees if e.manager_id}))
    return labels


@router.get("/positions", auth=perm("hr.employee.read"), response=list[PositionOut])
def list_positions(request):
    """Every position, ordered by title."""
    return [PositionOut.of(p) for p in queries.list_positions()]


@router.post("/positions", auth=perm("hr.position.manage"), response={201: PositionOut})
def create_position(request, data: PositionIn):
    """Create a position; `code`, if given, must be unique (409)."""
    position = commands.create_position(actor_id=request.auth.id, **data.model_dump())
    return Status(201, PositionOut.of(position))


@router.patch("/positions/{position_id}", auth=perm("hr.position.manage"), response=PositionOut)
def update_position(request, position_id: UUID, data: PositionPatch):
    """Edit a position; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    position = commands.update_position(position_id, changes, request.auth.id)
    return PositionOut.of(position)


@router.get("/employees", auth=perm("hr.employee.read"), response=list[EmployeeOut])
def list_employees(request):
    """Every employee, ordered by employee_no."""
    employees = queries.list_employees()
    labels = _labels_for(employees)
    return [EmployeeOut.of(e, labels) for e in employees]


@router.post("/employees", auth=perm("hr.employee.manage"), response={201: EmployeeOut})
def create_employee(request, data: EmployeeIn):
    """Create an employee; `employee_no` and a live `user_id` link must each be unique (409)."""
    params = CreateEmployeeParams(actor_id=request.auth.id, **data.model_dump())
    return Status(201, commands.create_employee(params))


@router.get("/employees/{employee_id}", auth=perm("hr.employee.read"), response=EmployeeOut)
def get_employee(request, employee_id: UUID):
    """A single employee by id."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HttpError(404, "employee not found")
    return EmployeeOut.of(employee, _labels_for([employee]))


@router.patch("/employees/{employee_id}", auth=perm("hr.employee.manage"), response=EmployeeOut)
def update_employee(request, employee_id: UUID, data: EmployeePatch):
    """Edit an employee; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_employee(employee_id, changes, request.auth.id)


@router.get("/me", auth=authenticated, response=EmployeeOut)
def me(request):
    """The caller's own employee record; 404 if the caller is not an employee."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    return EmployeeOut.of(employee, _labels_for([employee]))
