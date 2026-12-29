from uuid import UUID

from django.http import HttpResponse
from ninja import Query, Router
from ninja.errors import HttpError
from ninja.responses import Status

from easybiz.core.api.security import authenticated, perm
from easybiz.core.audit import service as audit
from easybiz.core.contracts import EmployeeProvider
from easybiz.core.iam import service as iam
from easybiz.core.kernel import capabilities
from easybiz.modules.payroll import commands, documents, exports, queries
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.types import (
    CarryForwardOut,
    ClawbackApproveIn,
    ClawbackOut,
    ComponentIn,
    ComponentOut,
    CreateComponentParams,
    CreateLoanParams,
    LoanIn,
    LoanOut,
    CreatePayGroupParams,
    CreateRunParams,
    CreateSalaryParams,
    CreateStructureParams,
    OkOut,
    PayGroupIn,
    PayGroupOut,
    PaymentMethodIn,
    PayslipDetailOut,
    PayslipOut,
    RunIn,
    RunOut,
    SalaryIn,
    SalaryOut,
    StructureIn,
    StatutorySchemeIn,
    StatutorySchemeOut,
    StructureOut,
    TaxRuleSetIn,
    TaxRuleSetOut,
    UpdateComponentParams,
    UpdatePayGroupParams,
    UpdateSalaryParams,
    UpdateStructureParams,
    ValidateComponentIn,
)

router = Router()


def run_or_404(run_id: UUID):
    run = queries.run(run_id)
    if run is None:
        raise HttpError(404, "pay run not found")
    return run


# --- components --------------------------------------------------------------


@router.get("/components", auth=perm("payroll.component.read"), response=list[ComponentOut])
def list_components(request):
    return [ComponentOut.of(c) for c in queries.all_components()]


@router.post("/components", auth=perm("payroll.component.manage"), response={201: ComponentOut})
def create_component(request, data: ComponentIn):
    component = commands.create_component(CreateComponentParams(actor_id=request.auth.id, **data.model_dump()))
    return Status(201, ComponentOut.of(component))


@router.post("/components/validate", auth=perm("payroll.component.manage"), response=OkOut)
def validate_component(request, data: ValidateComponentIn):
    commands.validate_component(data.code, data.method, data.config)
    return OkOut()


@router.put("/components/{component_id}", auth=perm("payroll.component.manage"), response=ComponentOut)
def update_component(request, component_id: UUID, data: ComponentIn):
    component = commands.update_component(
        UpdateComponentParams(actor_id=request.auth.id, component_id=component_id, **data.model_dump())
    )
    return ComponentOut.of(component)


# --- structures --------------------------------------------------------------


@router.get("/structures", auth=perm("payroll.structure.read"), response=list[StructureOut])
def list_structures(request):
    return [StructureOut.of(s) for s in queries.all_structures()]


@router.post("/structures", auth=perm("payroll.structure.manage"), response={201: StructureOut})
def create_structure(request, data: StructureIn):
    structure = commands.create_structure(CreateStructureParams(actor_id=request.auth.id, **data.model_dump()))
    return Status(201, StructureOut.of(structure))


@router.put("/structures/{structure_id}", auth=perm("payroll.structure.manage"), response=StructureOut)
def update_structure(request, structure_id: UUID, data: StructureIn):
    structure = commands.update_structure(
        UpdateStructureParams(actor_id=request.auth.id, structure_id=structure_id, **data.model_dump())
    )
    return StructureOut.of(structure)


# --- pay groups --------------------------------------------------------------


@router.get("/pay-groups", auth=perm("payroll.paygroup.read"), response=list[PayGroupOut])
def list_pay_groups(request):
    return [PayGroupOut.of(g) for g in queries.all_pay_groups()]


@router.post("/pay-groups", auth=perm("payroll.paygroup.manage"), response={201: PayGroupOut})
def create_pay_group(request, data: PayGroupIn):
    group = commands.create_pay_group(CreatePayGroupParams(actor_id=request.auth.id, **data.model_dump()))
    return Status(201, PayGroupOut.of(group))


@router.put("/pay-groups/{pay_group_id}", auth=perm("payroll.paygroup.manage"), response=PayGroupOut)
def update_pay_group(request, pay_group_id: UUID, data: PayGroupIn):
    group = commands.update_pay_group(
        UpdatePayGroupParams(actor_id=request.auth.id, pay_group_id=pay_group_id, **data.model_dump())
    )
    return PayGroupOut.of(group)


# --- salaries ----------------------------------------------------------------


@router.get("/salaries", auth=perm("payroll.salary.read"), response=list[SalaryOut])
def list_salaries(request, employee_id: UUID | None = Query(None)):
    return [SalaryOut.of(s) for s in queries.employee_salaries(employee_id)]


@router.post("/salaries", auth=perm("payroll.salary.manage"), response={201: SalaryOut})
def create_salary(request, data: SalaryIn):
    salary = commands.create_salary(CreateSalaryParams(actor_id=request.auth.id, **data.model_dump()))
    return Status(201, SalaryOut.of(salary))


@router.put("/salaries/{salary_id}", auth=perm("payroll.salary.manage"), response=SalaryOut)
def update_salary(request, salary_id: UUID, data: SalaryIn):
    salary = commands.update_salary(
        UpdateSalaryParams(actor_id=request.auth.id, salary_id=salary_id, **data.model_dump())
    )
    return SalaryOut.of(salary)


# --- runs --------------------------------------------------------------------


@router.get("/runs", auth=perm("payroll.run.read"), response=list[RunOut])
def list_runs(request):
    return [RunOut.of(r) for r in queries.all_runs()]


@router.post("/runs", auth=perm("payroll.run.manage"), response={201: RunOut})
def create_run(request, data: RunIn):
    run = commands.create_run(CreateRunParams(actor_id=request.auth.id, **data.model_dump()))
    return Status(201, RunOut.of(run))


@router.get("/runs/{run_id}", auth=perm("payroll.run.read"), response=RunOut)
def get_run(request, run_id: UUID):
    run = queries.run_detail(run_id)
    if run is None:
        raise HttpError(404, "pay run not found")
    return RunOut.of(run)


@router.get("/runs/{run_id}/payslips", auth=perm("payroll.run.read"), response=list[PayslipOut])
def run_payslips(request, run_id: UUID):
    return [PayslipOut.of(p) for p in queries.run_payslips(run_or_404(run_id))]


@router.post("/runs/{run_id}/compute", auth=perm("payroll.run.manage"), response=RunOut)
def compute_run(request, run_id: UUID):
    run, _failed = commands.compute_run(run_or_404(run_id), request.auth.id)
    return RunOut.of(run)


@router.post("/runs/{run_id}/submit", auth=perm("payroll.run.manage"), response=RunOut)
def submit_run(request, run_id: UUID):
    return RunOut.of(commands.submit_run(run_or_404(run_id), request.auth.id))


@router.post("/runs/{run_id}/mark-paid", auth=perm("payroll.run.pay"), response=RunOut)
def mark_paid(request, run_id: UUID):
    return RunOut.of(commands.mark_paid(run_or_404(run_id), request.auth.id))


def payout_csv(request, run_id: UUID, builder, filename: str) -> HttpResponse:
    run = run_or_404(run_id)
    if run.status not in (PayRunStatus.APPROVED, PayRunStatus.PAID):
        raise HttpError(409, "exports are available only for an approved or paid run")
    # Per-file action: the bank file carries account numbers + net, so which payout file was
    # pulled must be distinguishable in the audit trail.
    audit.record(request.auth.id, f"payroll.run.export.{filename.replace('-', '_')}", entity="payrun", entity_id=str(run.id))
    response = HttpResponse(builder(run), content_type="text/csv")
    response["Content-Disposition"] = f'attachment; filename="{filename}-{run.number}.csv"'
    return response


@router.get("/runs/{run_id}/bank-file", auth=perm("payroll.run.pay"))
def bank_file(request, run_id: UUID):
    return payout_csv(request, run_id, exports.bank_file_csv, "bank-file")


@router.get("/runs/{run_id}/cash-sheet", auth=perm("payroll.run.pay"))
def cash_sheet(request, run_id: UUID):
    return payout_csv(request, run_id, exports.cash_sheet_csv, "cash-sheet")


@router.get("/runs/{run_id}/journal", auth=perm("payroll.run.pay"))
def journal(request, run_id: UUID):
    return payout_csv(request, run_id, exports.journal_summary_csv, "journal")


# --- payslips ----------------------------------------------------------------


@router.get("/payslips", auth=perm("payroll.payslip.read"), response=list[PayslipOut])
def list_payslips(request, employee_id: UUID | None = Query(None)):
    return [PayslipOut.of(p) for p in queries.all_payslips(employee_id)]


@router.get("/payslips/mine", auth=perm("payroll.payslip.read_own"), response=list[PayslipOut])
def my_payslips(request):
    provider = capabilities.get(EmployeeProvider)
    employee = provider.find_by_user(request.auth.id) if provider else None
    if employee is None:
        return []
    return [PayslipOut.of(p) for p in queries.own_payslips(employee.id)]


@router.get("/loans", auth=perm("payroll.loan.read"), response=list[LoanOut])
def list_loans(request, employee_id: UUID | None = Query(None)):
    return [LoanOut.of(loan) for loan in queries.all_loans(employee_id)]


@router.get("/carry-forward", auth=perm("payroll.loan.read"), response=list[CarryForwardOut])
def list_carry_forward(request, employee_id: UUID | None = Query(None)):
    return [CarryForwardOut.of(row) for row in queries.all_carry_forward(employee_id)]


@router.get("/clawbacks", auth=perm("payroll.clawback.read"), response=list[ClawbackOut])
def list_clawbacks(request, employee_id: UUID | None = Query(None), status: str | None = Query(None)):
    return [ClawbackOut.of(cb) for cb in queries.all_clawbacks(employee_id, status)]


@router.post("/clawbacks/{clawback_id}/approve", auth=perm("payroll.clawback.manage"), response=ClawbackOut)
def approve_clawback(request, clawback_id: UUID, data: ClawbackApproveIn):
    return ClawbackOut.of(commands.approve_clawback(clawback_id, data.instalment, request.auth.id))


@router.post("/clawbacks/{clawback_id}/cancel", auth=perm("payroll.clawback.manage"), response=ClawbackOut)
def cancel_clawback(request, clawback_id: UUID):
    return ClawbackOut.of(commands.cancel_clawback(clawback_id, request.auth.id))


@router.post("/loans", auth=perm("payroll.loan.manage"), response={201: LoanOut})
def create_loan(request, data: LoanIn):
    loan = commands.create_loan(CreateLoanParams(actor_id=request.auth.id, **data.model_dump()))
    return Status(201, LoanOut.of(loan))


@router.post("/loans/{loan_id}/close", auth=perm("payroll.loan.manage"), response=LoanOut)
def close_loan(request, loan_id: UUID):
    return LoanOut.of(commands.close_loan(loan_id, request.auth.id))


@router.post("/payslips/{payslip_id}/payment-method", auth=perm("payroll.run.manage"), response=PayslipOut)
def set_payment_method(request, payslip_id: UUID, data: PaymentMethodIn):
    return PayslipOut.of(commands.set_payslip_payment_method(payslip_id, data.payment_method, request.auth.id))


def _payslip_for_reader(request, payslip_id: UUID):
    """The payslip if the caller may read it: `payslip.read` sees any; `payslip.read_own` sees only
    their own. Raises 404 (missing) / 403 (not permitted)."""
    payslip = queries.payslip_detail(payslip_id)
    if payslip is None:
        raise HttpError(404, "payslip not found")
    perms = iam.permissions_for(request.auth.id)
    if iam.has_permission(perms, "payroll.payslip.read"):
        return payslip
    if iam.has_permission(perms, "payroll.payslip.read_own"):
        provider = capabilities.get(EmployeeProvider)
        employee = provider.find_by_user(request.auth.id) if provider else None
        if employee is not None and payslip.employee_id == employee.id:
            return payslip
    raise HttpError(403, "not permitted to view this payslip")


@router.get("/payslips/{payslip_id}", auth=authenticated, response=PayslipDetailOut)
def get_payslip(request, payslip_id: UUID):
    """A payslip's full breakdown. `payslip.read` sees any; `payslip.read_own` sees only the
    caller's own (so an employee can open the payslip their 'My payslips' list links to)."""
    return PayslipDetailOut.of(_payslip_for_reader(request, payslip_id))


@router.get("/payslips/{payslip_id}/pdf", auth=authenticated)
def download_payslip_pdf(request, payslip_id: UUID):
    """The payslip as a PDF download, same read-or-own authorization as the detail view."""
    payslip = _payslip_for_reader(request, payslip_id)
    audit.record(request.auth.id, "payroll.payslip.download", entity="payslip", entity_id=str(payslip.id))
    response = HttpResponse(documents.payslip_pdf(payslip), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="payslip-{payslip.number or payslip.id}.pdf"'
    return response


# --- tax + statutory ---------------------------------------------------------


@router.get("/tax/rule-sets", auth=perm("payroll.tax.read"), response=list[TaxRuleSetOut])
def list_tax_rule_sets(request):
    return [TaxRuleSetOut.of(rs) for rs in queries.all_tax_rule_sets()]


@router.post("/tax/rule-sets", auth=perm("payroll.tax.manage"), response={201: TaxRuleSetOut})
def create_tax_rule_set(request, data: TaxRuleSetIn):
    return Status(201, TaxRuleSetOut.of(commands.create_tax_rule_set(request.auth.id, data)))


@router.get("/tax/rule-sets/{rule_set_id}", auth=perm("payroll.tax.read"), response=TaxRuleSetOut)
def get_tax_rule_set(request, rule_set_id: UUID):
    rs = queries.tax_rule_set(rule_set_id)
    if rs is None:
        raise HttpError(404, "tax rule set not found")
    return TaxRuleSetOut.of(rs)


@router.put("/tax/rule-sets/{rule_set_id}", auth=perm("payroll.tax.manage"), response=TaxRuleSetOut)
def update_tax_rule_set(request, rule_set_id: UUID, data: TaxRuleSetIn):
    return TaxRuleSetOut.of(commands.update_tax_rule_set(request.auth.id, rule_set_id, data))


@router.post("/tax/rule-sets/{rule_set_id}/activate", auth=perm("payroll.tax.manage"), response=TaxRuleSetOut)
def activate_tax_rule_set(request, rule_set_id: UUID):
    return TaxRuleSetOut.of(commands.activate_tax_rule_set(request.auth.id, rule_set_id))


@router.get("/statutory/schemes", auth=perm("payroll.tax.read"), response=list[StatutorySchemeOut])
def list_statutory_schemes(request):
    return [StatutorySchemeOut.of(s) for s in queries.all_statutory_schemes()]


@router.post("/statutory/schemes", auth=perm("payroll.tax.manage"), response={201: StatutorySchemeOut})
def create_statutory_scheme(request, data: StatutorySchemeIn):
    return Status(201, StatutorySchemeOut.of(commands.create_statutory_scheme(request.auth.id, data)))


@router.put("/statutory/schemes/{scheme_id}", auth=perm("payroll.tax.manage"), response=StatutorySchemeOut)
def update_statutory_scheme(request, scheme_id: UUID, data: StatutorySchemeIn):
    return StatutorySchemeOut.of(commands.update_statutory_scheme(request.auth.id, scheme_id, data))


@router.delete("/statutory/schemes/{scheme_id}", auth=perm("payroll.tax.manage"), response=dict)
def delete_statutory_scheme(request, scheme_id: UUID):
    commands.delete_statutory_scheme(request.auth.id, scheme_id)
    return {"ok": True}
