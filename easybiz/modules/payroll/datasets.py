from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.core.reporting.datasets import Column, Dataset, register_dataset
from easybiz.modules.payroll.models import Payslip


def _payslip_rows(params: dict) -> list[dict]:
    """Payslips with employee no/name resolved, filtered by status + period-start range."""
    qs = Payslip.objects.order_by("-period_start")
    status = (params.get("filters") or {}).get("status")
    if status:
        qs = qs.filter(status=status)
    df, dt = params.get("date_from"), params.get("date_to")
    if df:
        qs = qs.filter(period_start__gte=df)
    if dt:
        qs = qs.filter(period_start__lte=dt)
    slips = list(qs[: params.get("limit")])  # bound the query to the effective cap (also caps name resolution below)
    provider = capabilities.get(EmployeeProvider, optional=True)
    labels = {}
    if provider:
        for s in slips:
            if s.employee_id not in labels:
                info = provider.get(s.employee_id)
                labels[s.employee_id] = (info.number, info.full_name) if info else ("", "")
    return [
        {
            "employee_id": str(s.employee_id),
            "employee_no": labels.get(s.employee_id, ("", ""))[0],
            "name": labels.get(s.employee_id, ("", ""))[1],
            "number": s.number,
            "period_start": s.period_start.isoformat(),
            "period_end": s.period_end.isoformat(),
            "gross": str(s.gross),
            "total_deductions": str(s.total_deductions),
            "net": str(s.net),
            "status": s.status,
        }
        for s in slips
    ]


def register() -> None:
    register_dataset(Dataset(
        key="payroll.payslips", label="Payslips", permission="payroll.payslip.read",
        columns=[
            Column("employee_no", "string", "Employee no"),
            Column("name", "string", "Name"),
            Column("number", "string", "Payslip"),
            Column("period_start", "date", "Period start"),
            Column("period_end", "date", "Period end"),
            Column("gross", "number", "Gross"),
            Column("total_deductions", "number", "Deductions"),
            Column("net", "number", "Net"),
            Column("status", "string", "Status"),
        ],
        filterable=["status"], date_column="period_start", join_keys=["employee_id"],
        rows=_payslip_rows,
    ))
