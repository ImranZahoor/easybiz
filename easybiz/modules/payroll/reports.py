from decimal import Decimal

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.core.org import service as org
from easybiz.core.reporting.datasets import Column
from easybiz.core.reporting.reports import Report, register_report
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.models import Payslip

_FINAL_RUN_STATUSES = (PayRunStatus.APPROVED.value, PayRunStatus.PAID.value)


def _money(amount) -> str:
    return f"{amount:,.2f}"


def _period_slips(params: dict):
    # Only finalized payroll (approved or paid runs) belongs in a money report — never draft/pending/
    # rejected runs or run-less preview payslips.
    qs = Payslip.objects.filter(pay_run__status__in=_FINAL_RUN_STATUSES).order_by("period_start")
    if params.get("date_from"):
        qs = qs.filter(period_start__gte=params["date_from"])
    if params.get("date_to"):
        qs = qs.filter(period_start__lte=params["date_to"])
    return list(qs)


def _labels(employee_ids):
    provider = capabilities.get(EmployeeProvider, optional=True)
    out = {}
    if provider:
        for eid in set(employee_ids):
            info = provider.get(eid)
            out[eid] = info
    return out


def _register_build(params: dict) -> dict:
    slips = _period_slips(params)
    infos = _labels([s.employee_id for s in slips])
    rows = [
        {
            "employee_no": (infos.get(s.employee_id).number if infos.get(s.employee_id) else ""),
            "name": (infos.get(s.employee_id).full_name if infos.get(s.employee_id) else ""),
            "gross": _money(s.gross), "total_deductions": _money(s.total_deductions), "net": _money(s.net),
        }
        for s in slips
    ]
    gross = sum((s.gross for s in slips), Decimal(0))
    ded = sum((s.total_deductions for s in slips), Decimal(0))
    net = sum((s.net for s in slips), Decimal(0))
    return {
        "context": {
            "date_from": params.get("date_from", ""), "date_to": params.get("date_to", ""),
            "rows": rows, "count": len(rows),
            "total_gross": _money(gross), "total_deductions": _money(ded), "total_net": _money(net),
        },
        "columns": [Column("employee_no", "string", "Employee no"), Column("name", "string", "Name"),
                    Column("gross", "number", "Gross"), Column("total_deductions", "number", "Deductions"),
                    Column("net", "number", "Net")],
        "rows": rows,
    }


def _cost_by_department_build(params: dict) -> dict:
    slips = _period_slips(params)
    infos = _labels([s.employee_id for s in slips])
    unit_names = {u["id"]: u["name"] for u in _flat_units()}
    agg: dict = {}
    for s in slips:
        info = infos.get(s.employee_id)
        dept = unit_names.get(info.org_unit_id, "—") if (info and info.org_unit_id) else "—"
        a = agg.setdefault(dept, {"department": dept, "gross": Decimal(0), "total_deductions": Decimal(0), "net": Decimal(0), "headcount": set()})
        a["gross"] += s.gross
        a["total_deductions"] += s.total_deductions
        a["net"] += s.net
        a["headcount"].add(s.employee_id)
    rows = [
        {"department": a["department"], "headcount": len(a["headcount"]),
         "gross": _money(a["gross"]), "total_deductions": _money(a["total_deductions"]), "net": _money(a["net"])}
        for a in sorted(agg.values(), key=lambda x: x["department"])
    ]
    net = sum((s.net for s in slips), Decimal(0))
    gross = sum((s.gross for s in slips), Decimal(0))
    ded = sum((s.total_deductions for s in slips), Decimal(0))
    return {
        "context": {
            "date_from": params.get("date_from", ""), "date_to": params.get("date_to", ""),
            "rows": rows, "total_gross": _money(gross), "total_deductions": _money(ded), "total_net": _money(net),
        },
        "columns": [Column("department", "string", "Department"), Column("headcount", "number", "Headcount"),
                    Column("gross", "number", "Gross"), Column("total_deductions", "number", "Deductions"),
                    Column("net", "number", "Net")],
        "rows": rows,
    }


def _flat_units() -> list[dict]:
    out: list[dict] = []

    def walk(nodes):
        for n in nodes:
            out.append({"id": n["id"], "name": n["name"]})
            walk(n["children"])

    walk(org.tree())
    return out


_REGISTER_TEMPLATE = """
<html><head><style>
 body{font-family:Helvetica,sans-serif;font-size:11px;color:#222}
 h1{font-size:16px;margin:0} table{width:100%;border-collapse:collapse;margin-top:8px}
 th,td{padding:4px 6px;border-bottom:1px solid #ddd;text-align:left} th.amt,td.amt{text-align:right}
 tr.total td{font-weight:bold;border-top:2px solid #333}
</style></head><body>
 <h1>Payroll register</h1>
 <div>Period {{ date_from }} to {{ date_to }} · {{ count }} payslips</div>
 <table>
  <tr><th>Employee no</th><th>Name</th><th class="amt">Gross</th><th class="amt">Deductions</th><th class="amt">Net</th></tr>
  {% for r in rows %}<tr><td>{{ r.employee_no }}</td><td>{{ r.name }}</td><td class="amt">{{ r.gross }}</td><td class="amt">{{ r.total_deductions }}</td><td class="amt">{{ r.net }}</td></tr>{% endfor %}
  <tr class="total"><td colspan="2">Total</td><td class="amt">{{ total_gross }}</td><td class="amt">{{ total_deductions }}</td><td class="amt">{{ total_net }}</td></tr>
 </table>
</body></html>
"""

_COST_TEMPLATE = """
<html><head><style>
 body{font-family:Helvetica,sans-serif;font-size:11px;color:#222}
 h1{font-size:16px;margin:0} table{width:100%;border-collapse:collapse;margin-top:8px}
 th,td{padding:4px 6px;border-bottom:1px solid #ddd;text-align:left} th.amt,td.amt{text-align:right}
 tr.total td{font-weight:bold;border-top:2px solid #333}
</style></head><body>
 <h1>Payroll cost by department</h1>
 <div>Period {{ date_from }} to {{ date_to }}</div>
 <table>
  <tr><th>Department</th><th class="amt">Headcount</th><th class="amt">Gross</th><th class="amt">Deductions</th><th class="amt">Net</th></tr>
  {% for r in rows %}<tr><td>{{ r.department }}</td><td class="amt">{{ r.headcount }}</td><td class="amt">{{ r.gross }}</td><td class="amt">{{ r.total_deductions }}</td><td class="amt">{{ r.net }}</td></tr>{% endfor %}
  <tr class="total"><td>Total</td><td class="amt"></td><td class="amt">{{ total_gross }}</td><td class="amt">{{ total_deductions }}</td><td class="amt">{{ total_net }}</td></tr>
 </table>
</body></html>
"""

_SAMPLE = {"date_from": "2026-07-01", "date_to": "2026-07-31", "rows": [], "count": 0,
           "total_gross": "0.00", "total_deductions": "0.00", "total_net": "0.00"}


def register() -> None:
    register_report(Report(
        key="payroll.register", label="Payroll register", permission="payroll.payslip.read",
        params=["date_from", "date_to"], build=_register_build,
        default_template=_REGISTER_TEMPLATE, sample_context=_SAMPLE))
    register_report(Report(
        key="payroll.cost_by_department", label="Payroll cost by department", permission="payroll.payslip.read",
        params=["date_from", "date_to"], build=_cost_by_department_build,
        default_template=_COST_TEMPLATE, sample_context=_SAMPLE))
