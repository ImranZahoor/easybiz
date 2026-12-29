from django.db import connection

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.core.reporting import documents as reporting
from easybiz.modules.payroll.enums import ComponentKind
from easybiz.modules.payroll.models import PayComponent

PAYSLIP_DOC_KEY = "payslip"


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


# A representative context for previewing a payslip template in the editor.
PAYSLIP_SAMPLE_CONTEXT = {
    "company": "Acme Pakistan (Pvt) Ltd",
    "employee_name": "Sana Malik",
    "employee_no": "EMP-0001",
    "number": "PS-2026-00001",
    "currency": "PKR",
    "period_start": "2026-07-01",
    "period_end": "2026-07-31",
    "earnings": [{"label": "Basic", "amount": "100,000.00"}, {"label": "House rent", "amount": "40,000.00"}],
    "deductions": [{"label": "Income tax", "amount": "5,000.00"}, {"label": "EOBI (employee)", "amount": "400.00"}],
    "employer_contributions": [{"label": "EOBI (employer)", "amount": "2,000.00"}],
    "gross": "140,000.00",
    "total_deductions": "5,400.00",
    "net": "134,600.00",
}


def register() -> None:
    """Register the payslip as a tenant-configurable document type (default template + preview sample)."""
    reporting.register_document_type(reporting.DocumentType(
        key=PAYSLIP_DOC_KEY, label="Payslip", default_template=PAYSLIP_TEMPLATE,
        sample_context=PAYSLIP_SAMPLE_CONTEXT))


def payslip_pdf(payslip) -> bytes:
    """A payslip's PDF bytes — rendered via the tenant's payslip template override, else the default.
    Takes the payslip object (the endpoint handles 404 for a missing id)."""
    return reporting.render_pdf_document(PAYSLIP_DOC_KEY, payslip_context(payslip))
