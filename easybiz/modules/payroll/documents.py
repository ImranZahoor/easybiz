from django.db import connection

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.core.reporting.renderer import html_to_pdf, render_html
from easybiz.modules.payroll.enums import ComponentKind
from easybiz.modules.payroll.models import PayComponent


def _money(amount) -> str:
    return f"{amount:,.2f}"


def payslip_context(payslip) -> dict:
    """Render-ready view of a payslip: lines grouped by kind (shown only), names resolved from the
    component version, totals from the stored payslip (never recomputed), employee from the provider."""
    lines = list(payslip.lines.filter(shown_on_payslip=True).order_by("sequence"))
    names = {c.id: c.name for c in PayComponent.objects.filter(id__in=[l.component_version_id for l in lines])}

    def rows(kind):
        return [
            {"label": names.get(line.component_version_id, line.component_code), "amount": _money(line.amount)}
            for line in lines
            if line.kind == kind
        ]

    provider = capabilities.get(EmployeeProvider, optional=True)
    info = provider.get(payslip.employee_id) if provider else None
    return {
        "company": getattr(connection.tenant, "name", ""),
        "employee_name": info.full_name if info else "",
        "employee_no": info.number if info else str(payslip.employee_id),
        "number": payslip.number,
        "currency": payslip.currency,
        "period_start": payslip.period_start.isoformat(),
        "period_end": payslip.period_end.isoformat(),
        "earnings": rows(ComponentKind.EARNING.value),
        "deductions": rows(ComponentKind.DEDUCTION.value),
        "employer_contributions": rows(ComponentKind.EMPLOYER_CONTRIBUTION.value),
        "gross": _money(payslip.gross),
        "total_deductions": _money(payslip.total_deductions),
        "net": _money(payslip.net),
    }


# Default payslip template (code default for v1; a tenant-configurable override is reporting slice 2).
PAYSLIP_TEMPLATE = """
<html><head><style>
  body { font-family: Helvetica, sans-serif; font-size: 11px; color: #222; }
  h1 { font-size: 18px; margin: 0; }
  .muted { color: #666; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #ddd; }
  th.amt, td.amt { text-align: right; }
  .section { margin-top: 14px; font-weight: bold; }
  .net { margin-top: 12px; font-size: 14px; font-weight: bold; }
</style></head><body>
  <h1>{{ company }}</h1>
  <div class="muted">Payslip {{ number }}</div>
  <table>
    <tr><td>Employee</td><td>{{ employee_name }} ({{ employee_no }})</td></tr>
    <tr><td>Period</td><td>{{ period_start }} to {{ period_end }}</td></tr>
  </table>
  <div class="section">Earnings</div>
  <table>
    <tr><th>Component</th><th class="amt">Amount ({{ currency }})</th></tr>
    {% for r in earnings %}<tr><td>{{ r.label }}</td><td class="amt">{{ r.amount }}</td></tr>{% endfor %}
    <tr><td><b>Gross</b></td><td class="amt"><b>{{ gross }}</b></td></tr>
  </table>
  <div class="section">Deductions</div>
  <table>
    <tr><th>Component</th><th class="amt">Amount ({{ currency }})</th></tr>
    {% for r in deductions %}<tr><td>{{ r.label }}</td><td class="amt">{{ r.amount }}</td></tr>{% endfor %}
    <tr><td><b>Total deductions</b></td><td class="amt"><b>{{ total_deductions }}</b></td></tr>
  </table>
  <div class="net">Net pay: {{ currency }} {{ net }}</div>
  {% if employer_contributions %}
  <div class="section">Employer contributions (not deducted from net)</div>
  <table>
    <tr><th>Component</th><th class="amt">Amount ({{ currency }})</th></tr>
    {% for r in employer_contributions %}<tr><td>{{ r.label }}</td><td class="amt">{{ r.amount }}</td></tr>{% endfor %}
  </table>
  {% endif %}
</body></html>
"""


def payslip_pdf(payslip) -> bytes:
    """A payslip's PDF bytes. Takes the payslip object (the endpoint handles 404 for a missing id)."""
    return html_to_pdf(render_html(PAYSLIP_TEMPLATE, payslip_context(payslip)))
