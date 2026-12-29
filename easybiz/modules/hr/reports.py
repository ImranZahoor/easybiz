from datetime import date

from easybiz.core.org import service as org
from easybiz.core.reporting.datasets import Column
from easybiz.core.reporting.reports import Report, register_report
from easybiz.modules.hr import queries


def _flat_units() -> dict:
    out: dict = {}

    def walk(nodes):
        for n in nodes:
            out[str(n["id"])] = n["name"]
            walk(n["children"])

    walk(org.tree())
    return out


def _headcount_build(params: dict) -> dict:
    units = _flat_units()
    by_dept = [
        {"group": units.get(r["key"], "—") if r["key"] else "—", "count": r["count"]}
        for r in queries.headcount("org_unit", active_only=True)
    ]
    by_status = [{"group": (r["key"] or "—").title(), "count": r["count"]} for r in queries.headcount("status")]
    total = sum(r["count"] for r in by_dept)  # active headcount (by_status shows the full status breakdown)
    # the CSV/preview table = the by-department breakdown (the primary view)
    rows = [{"department": r["group"], "count": r["count"]} for r in by_dept]
    return {
        "context": {"total": total, "by_department": by_dept, "by_status": by_status},
        "columns": [Column("department", "string", "Department"), Column("count", "number", "Headcount")],
        "rows": rows,
    }


def _turnover_tenure_build(params: dict) -> dict:
    start = date.fromisoformat(params["date_from"]) if params.get("date_from") else date(date.today().year, 1, 1)
    end = date.fromisoformat(params["date_to"]) if params.get("date_to") else date.today()
    t = queries.turnover(start, end)
    ten = queries.tenure(date.today())
    buckets = [{"bucket": k, "count": v} for k, v in ten["buckets"].items()]
    return {
        "context": {
            "date_from": start.isoformat(), "date_to": end.isoformat(),
            "hires": t["hires"], "terminations": t["terminations"], "net": t["net"],
            "active": ten["employee_count"], "average_years": round(ten["average_days"] / 365, 1), "buckets": buckets,
        },
        "columns": [Column("bucket", "string", "Tenure"), Column("count", "number", "Employees")],
        "rows": buckets,
    }


_HEADCOUNT_TEMPLATE = """
<html><head><style>
 body{font-family:Helvetica,sans-serif;font-size:11px;color:#222}
 h1{font-size:16px;margin:0} h2{font-size:12px;margin:12px 0 4px} table{width:100%;border-collapse:collapse}
 th,td{padding:4px 6px;border-bottom:1px solid #ddd;text-align:left} td.amt,th.amt{text-align:right}
</style></head><body>
 <h1>Headcount summary</h1>
 <div>Total employees: {{ total }}</div>
 <h2>By department</h2>
 <table><tr><th>Department</th><th class="amt">Headcount</th></tr>
  {% for r in by_department %}<tr><td>{{ r.group }}</td><td class="amt">{{ r.count }}</td></tr>{% endfor %}</table>
 <h2>By status</h2>
 <table><tr><th>Status</th><th class="amt">Headcount</th></tr>
  {% for r in by_status %}<tr><td>{{ r.group }}</td><td class="amt">{{ r.count }}</td></tr>{% endfor %}</table>
</body></html>
"""

_TURNOVER_TEMPLATE = """
<html><head><style>
 body{font-family:Helvetica,sans-serif;font-size:11px;color:#222}
 h1{font-size:16px;margin:0} h2{font-size:12px;margin:12px 0 4px} table{width:100%;border-collapse:collapse}
 th,td{padding:4px 6px;border-bottom:1px solid #ddd;text-align:left} td.amt,th.amt{text-align:right}
</style></head><body>
 <h1>Turnover &amp; tenure</h1>
 <div>Period {{ date_from }} to {{ date_to }}</div>
 <table>
  <tr><td>Hires</td><td class="amt">{{ hires }}</td></tr>
  <tr><td>Terminations</td><td class="amt">{{ terminations }}</td></tr>
  <tr><td>Net change</td><td class="amt">{{ net }}</td></tr>
  <tr><td>Active employees</td><td class="amt">{{ active }}</td></tr>
  <tr><td>Average tenure (years)</td><td class="amt">{{ average_years }}</td></tr>
 </table>
 <h2>Tenure distribution</h2>
 <table><tr><th>Tenure</th><th class="amt">Employees</th></tr>
  {% for r in buckets %}<tr><td>{{ r.bucket }}</td><td class="amt">{{ r.count }}</td></tr>{% endfor %}</table>
</body></html>
"""


def register() -> None:
    register_report(Report(
        key="hr.headcount", label="Headcount summary", permission="hr.employee.read",
        params=[], build=_headcount_build, default_template=_HEADCOUNT_TEMPLATE,
        sample_context={"total": 0, "by_department": [], "by_status": []}))
    register_report(Report(
        key="hr.turnover_tenure", label="Turnover & tenure", permission="hr.report.read",
        params=["date_from", "date_to"], build=_turnover_tenure_build, default_template=_TURNOVER_TEMPLATE,
        sample_context={"date_from": "", "date_to": "", "hires": 0, "terminations": 0, "net": 0,
                        "active": 0, "average_years": 0, "buckets": []}))
