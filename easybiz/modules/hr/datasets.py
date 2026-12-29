from easybiz.core.org import service as org
from easybiz.core.reporting.datasets import Column, Dataset, register_dataset
from easybiz.modules.hr.models import Employee, Position


def _employee_rows(params: dict) -> list[dict]:
    """Employees with designation + department resolved, filtered by status + hire-date range."""
    qs = Employee.objects.select_related("position").order_by("employee_no")
    status = (params.get("filters") or {}).get("status")
    if status:
        qs = qs.filter(status=status)
    df, dt = params.get("date_from"), params.get("date_to")
    if df:
        qs = qs.filter(hire_date__gte=df)
    if dt:
        qs = qs.filter(hire_date__lte=dt)
    employees = list(qs[: params.get("limit")])  # bound the query to the effective cap
    titles = {p.id: p.title for p in Position.objects.all()}
    units = {u["id"]: u["name"] for u in _flat_units()}
    return [
        {
            "employee_id": str(e.id),
            "employee_no": e.employee_no,
            "name": f"{e.first_name} {e.last_name}".strip(),
            "status": e.status,
            "designation": titles.get(e.position_id, "") if e.position_id else "",
            "department": units.get(e.org_unit_id, "") if e.org_unit_id else "",
            "hire_date": e.hire_date.isoformat() if e.hire_date else "",
        }
        for e in employees
    ]


def _flat_units() -> list[dict]:
    out: list[dict] = []

    def walk(nodes):
        for n in nodes:
            out.append({"id": n["id"], "name": n["name"]})
            walk(n["children"])

    walk(org.tree())
    return out


def register() -> None:
    register_dataset(Dataset(
        key="hr.employees", label="Employees", permission="hr.employee.read",
        columns=[
            Column("employee_no", "string", "Employee no"),
            Column("name", "string", "Name"),
            Column("status", "string", "Status"),
            Column("designation", "string", "Designation"),
            Column("department", "string", "Department"),
            Column("hire_date", "date", "Hire date"),
        ],
        filterable=["status"], date_column="hire_date", join_keys=["employee_id"],
        rows=_employee_rows,
    ))
