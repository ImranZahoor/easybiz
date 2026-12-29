import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.hr.models import Employee
from easybiz.modules.payroll.documents import PAYSLIP_TEMPLATE, payslip_context, payslip_pdf
from easybiz.modules.payroll.models import PayComponent, PayGroup, Payslip, PayslipLine
from easybiz.core.reporting.renderer import render_html


def _payslip(tenant):
    with tenant_context(tenant):
        emp = Employee.objects.create(employee_no="E-9", first_name="Sana", last_name="Malik",
                                      hire_date=date(2024, 1, 1))
        basic = PayComponent.objects.create(code="basic", name="Basic", kind="earning", method="fixed", effective_from=date(2020, 1, 1))
        # income_tax / eobi_er marker components are seeded on payroll enable — reuse them.
        tax = PayComponent.objects.filter(code="income_tax").first()
        eobi_er = PayComponent.objects.filter(code="eobi_er").first()
        pg = PayGroup.objects.create(code="m", name="M", frequency="monthly", proration="fixed_30", hours_per_day=Decimal("8"), rounding=Decimal("1"))
        slip = Payslip.objects.create(employee_id=emp.id, pay_group=pg, period_start=date(2025, 7, 1),
                                      period_end=date(2025, 7, 31), number="PS-2025-00001", currency="PKR",
                                      gross=Decimal("100000"), total_deductions=Decimal("500"), net=Decimal("99500"))
        PayslipLine.objects.create(payslip=slip, sequence=1, component_code="basic", component_version_id=basic.id, kind="earning", method="fixed", amount=Decimal("100000"))
        PayslipLine.objects.create(payslip=slip, sequence=2, component_code="income_tax", component_version_id=tax.id, kind="deduction", method="fixed", amount=Decimal("500"))
        PayslipLine.objects.create(payslip=slip, sequence=3, component_code="eobi_er", component_version_id=eobi_er.id, kind="employer_contribution", method="fixed", amount=Decimal("2000"))
        return emp, slip


def test_payslip_context_groups_lines_and_resolves_employee(synced, provision):
    tenant = provision(slug="pdf1", modules=("hr", "payroll"))
    _, slip = _payslip(tenant)
    with tenant_context(tenant):
        ctx = payslip_context(slip)
    assert ctx["employee_no"] == "E-9" and ctx["employee_name"] == "Sana Malik"
    assert [r["label"] for r in ctx["earnings"]] == ["Basic"]
    assert [r["label"] for r in ctx["deductions"]] == ["Income tax"]
    assert [r["label"] for r in ctx["employer_contributions"]] == ["EOBI (employer)"]
    assert ctx["gross"] == "100,000.00" and ctx["net"] == "99,500.00"


def test_payslip_pdf_renders(synced, provision):
    tenant = provision(slug="pdf2", modules=("hr", "payroll"))
    _, slip = _payslip(tenant)
    with tenant_context(tenant):
        html = render_html(PAYSLIP_TEMPLATE, payslip_context(slip))
        assert "E-9" in html and "Sana Malik" in html and "99,500.00" in html  # net shown
        pdf = payslip_pdf(slip)
    assert pdf.startswith(b"%PDF") and len(pdf) > 500


def test_payslip_pdf_uses_tenant_template_override(synced, provision):
    from easybiz.core.reporting import documents as reporting
    from easybiz.modules.payroll.documents import PAYSLIP_DOC_KEY
    tenant = provision(slug="pdf3", modules=("hr", "payroll"))
    _, slip = _payslip(tenant)
    with tenant_context(tenant):
        # default render contains the standard header; an override changes it.
        assert reporting.get_document_type(PAYSLIP_DOC_KEY).label == "Payslip"
        reporting.set_template(PAYSLIP_DOC_KEY, "<html><body>CUSTOM {{ employee_no }} NET {{ net }}</body></html>")
        from easybiz.core.reporting.documents import render_document
        html = render_document(PAYSLIP_DOC_KEY, __import__("easybiz.modules.payroll.documents", fromlist=["payslip_context"]).payslip_context(slip))
        assert "CUSTOM E-9 NET 99,500.00" in html
        assert payslip_pdf(slip).startswith(b"%PDF")  # still renders a PDF with the override
