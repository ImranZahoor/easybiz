from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from easybiz.core.audit import service as audit
from easybiz.core.contracts import EmployeePayDetails, EmployeeProvider
from easybiz.core.errors import DomainError
from easybiz.core.events import service as events
from easybiz.core.kernel import capabilities
from easybiz.core.numbering import service as numbering
from easybiz.core.workflow import service as workflow
from easybiz.modules.payroll import engine, formula, queries
from easybiz.modules.payroll.enums import (
    CarryForwardStatus,
    ClawbackStatus,
    ComponentKind,
    LoanStatus,
    PaymentMethod,
    PayRunStatus,
    PayslipStatus,
)
from easybiz.modules.payroll.errors import PayrollError
from easybiz.modules.payroll.models import (
    ClawbackObligation,
    DeductionCarryForward,
    EmployeeLoan,
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayRun,
    Payslip,
    PayslipLine,
    SalaryStructure,
    StatutoryScheme,
    StructureComponent,
    TaxRuleSet,
    TaxSlab,
)
from easybiz.modules.payroll.types import (
    CreateComponentParams,
    CreateLoanParams,
    CreatePayGroupParams,
    CreateRunParams,
    CreateSalaryParams,
    CreateStructureParams,
    StructureFields,
    UpdateComponentParams,
    UpdatePayGroupParams,
    UpdateSalaryParams,
    UpdateStructureParams,
)

# Names the formula namespace reserves (pay constants + the employee attributes the engine exposes).
# A component code may not collide with these, so formula names resolve unambiguously.
RESERVED_NAMES = {
    "divisor_days",
    "hours_per_day",
    "days_in_service",
    "grade",
    "worker_type",
    "work_province",
    "status",
    "salary_amount",
    "lop_days",
    "period_working_days",
    "lop",      # seeded LOP component code — an admin component may not shadow it
    "loan",     # seeded loan-recovery marker code
    "arrears",  # seeded arrears marker code
    "carryforward",  # seeded carry-forward recovery marker code
    "clawback",  # seeded overpayment-clawback marker code
    "income_tax",  # seeded income-tax marker code
}


def validate_component(code: str, method: str, config: dict) -> None:
    """Reject a component whose code is reserved or whose dependencies form a cycle across components."""
    if code in RESERVED_NAMES:
        raise PayrollError(f"component code {code!r} is a reserved name")
    codes = set(PayComponent.objects.values_list("code", flat=True)) | {code}
    deps = {c.code: engine.component_deps(c.method, c.config, codes) for c in PayComponent.objects.all()}
    deps[code] = engine.component_deps(method, config, codes)
    formula.topological_order(deps)  # raises FormulaError on a cycle


def component_fields(params) -> dict:
    return dict(
        code=params.code, name=params.name, kind=params.kind, method=params.method,
        config=params.config, prorated=params.prorated, taxable=params.taxable,
        shown_on_payslip=params.shown_on_payslip, limits=params.limits,
        deferrable=params.deferrable, deferral_priority=params.deferral_priority,
        effective_from=params.effective_from, effective_to=params.effective_to,
    )


def create_component(params: CreateComponentParams) -> PayComponent:
    validate_component(params.code, params.method, params.config)
    if PayComponent.objects.filter(code=params.code, effective_from=params.effective_from).exists():
        raise PayrollError(f"component {params.code!r} already exists from {params.effective_from}", 409)
    component = PayComponent.objects.create(**component_fields(params))
    audit.record(params.actor_id, "payroll.component.created", entity="component", entity_id=str(component.id))
    return component


def update_component(params: UpdateComponentParams) -> PayComponent:
    component = queries.component(params.component_id)
    if component is None:
        raise PayrollError("component not found", 404)
    validate_component(params.code, params.method, params.config)
    # Freeze deferrable once the component has been computed into ANY payslip: a stored line.deferrable
    # that later diverges from the component would make entitlement_of (stored flag) disagree with
    # shadow_entitlement (current config) and fabricate arrears. A line is written at compute and never
    # refreshed through submit/pay, so "paid only" is too narrow — reclassify via a new effective-dated
    # version instead. (deferral_priority is not part of entitlement, so it is not frozen.)
    if params.deferrable != component.deferrable and PayslipLine.objects.filter(
        component_version_id=component.id
    ).exists():
        raise PayrollError(
            "cannot change deferrable on a component already computed into a payslip; "
            "add a new effective-dated version instead", 422
        )
    for field, value in component_fields(params).items():
        setattr(component, field, value)
    component.save()
    audit.record(params.actor_id, "payroll.component.updated", entity="component", entity_id=str(component.id))
    return component


def set_structure_components(structure: SalaryStructure, rows: list[StructureFields]) -> None:
    """Replace a structure's component rows with ``rows`` (component_code, order, config_override)."""
    structure.components.all().delete()
    for row in rows:
        StructureComponent.objects.create(
            structure=structure, component_code=row.component_code, order=row.order,
            config_override=row.config_override,
        )


def create_structure(params: CreateStructureParams) -> SalaryStructure:
    if SalaryStructure.objects.filter(code=params.code, effective_from=params.effective_from).exists():
        raise PayrollError(f"structure {params.code!r} already exists from {params.effective_from}", 409)
    with transaction.atomic():
        structure = SalaryStructure.objects.create(
            code=params.code, name=params.name,
            effective_from=params.effective_from, effective_to=params.effective_to,
        )
        set_structure_components(structure, params.components)
    audit.record(params.actor_id, "payroll.structure.created", entity="structure", entity_id=str(structure.id))
    return structure


def update_structure(params: UpdateStructureParams) -> SalaryStructure:
    structure = queries.structure(params.structure_id)
    if structure is None:
        raise PayrollError("structure not found", 404)
    with transaction.atomic():
        structure.code = params.code
        structure.name = params.name
        structure.effective_from = params.effective_from
        structure.effective_to = params.effective_to
        structure.save()
        set_structure_components(structure, params.components)
    audit.record(params.actor_id, "payroll.structure.updated", entity="structure", entity_id=str(structure.id))
    return structure


def pay_group_fields(params) -> dict:
    return dict(
        code=params.code, name=params.name, frequency=params.frequency, proration=params.proration,
        hours_per_day=params.hours_per_day, rounding=params.rounding,
        max_deduction_pct=params.max_deduction_pct, min_net=params.min_net,
    )


def validate_pay_group(params) -> None:
    if not (Decimal(0) < params.max_deduction_pct <= Decimal(1)):
        raise PayrollError("max_deduction_pct must be greater than 0 and at most 1", 422)
    if params.min_net < Decimal(0):
        raise PayrollError("min_net must not be negative", 422)


def create_pay_group(params: CreatePayGroupParams) -> PayGroup:
    validate_pay_group(params)
    if PayGroup.objects.filter(code=params.code).exists():
        raise PayrollError(f"pay group {params.code!r} already exists", 409)
    group = PayGroup.objects.create(**pay_group_fields(params))
    audit.record(params.actor_id, "payroll.paygroup.created", entity="paygroup", entity_id=str(group.id))
    return group


def update_pay_group(params: UpdatePayGroupParams) -> PayGroup:
    validate_pay_group(params)
    group = queries.pay_group(params.pay_group_id)
    if group is None:
        raise PayrollError("pay group not found", 404)
    for field, value in pay_group_fields(params).items():
        setattr(group, field, value)
    group.save()
    audit.record(params.actor_id, "payroll.paygroup.updated", entity="paygroup", entity_id=str(group.id))
    return group


def set_payslip_payment_method(payslip_id, method, actor_id) -> "Payslip":
    """Override a payslip's payment method while its run is draft (e.g. pay a joiner with no bank
    account in cash this period). Fixed once the run is submitted/paid."""
    payslip = Payslip.objects.filter(id=payslip_id).select_related("pay_run").first()
    if payslip is None:
        raise PayrollError("payslip not found", 404)
    if payslip.pay_run is None or payslip.pay_run.status != PayRunStatus.DRAFT:
        raise PayrollError("payment method can only change while the run is draft", 409)
    if method not in {m.value for m in PaymentMethod}:
        raise PayrollError("invalid payment method", 422)
    payslip.payment_method = method
    payslip.save(update_fields=["payment_method"])
    audit.record(actor_id, "payroll.payslip.payment_method", entity="payslip", entity_id=str(payslip.id))
    return payslip


def create_loan(params: CreateLoanParams) -> EmployeeLoan:
    if params.principal <= Decimal(0) or params.installment <= Decimal(0):
        raise PayrollError("loan principal and installment must be greater than 0", 422)
    loan = EmployeeLoan.objects.create(
        employee_id=params.employee_id, principal=params.principal, installment=params.installment,
        balance=params.principal, currency=params.currency, note=params.note,
        created_by=params.actor_id, number=numbering.next_number("payroll_loan"),
    )
    audit.record(params.actor_id, "payroll.loan.created", entity="loan", entity_id=str(loan.id))
    return loan


def close_loan(loan_id, actor_id) -> EmployeeLoan:
    loan = queries.loan(loan_id)
    if loan is None:
        raise PayrollError("loan not found", 404)
    loan.status = LoanStatus.CLOSED.value
    loan.save(update_fields=["status"])
    audit.record(actor_id, "payroll.loan.closed", entity="loan", entity_id=str(loan.id))
    return loan


def approve_clawback(clawback_id, instalment: Decimal, actor_id) -> ClawbackObligation:
    """Activate a pending clawback and set its per-period instalment (0 < instalment ≤ amount)."""
    with transaction.atomic():
        clawback = ClawbackObligation.objects.select_for_update().filter(id=clawback_id).first()
        if clawback is None:
            raise PayrollError("clawback not found", 404)
        if clawback.status != ClawbackStatus.PENDING_APPROVAL.value:
            raise PayrollError("only a pending clawback can be approved", 409)
        if not (Decimal(0) < instalment <= clawback.amount):
            raise PayrollError("instalment must be greater than 0 and at most the clawback amount", 422)
        clawback.instalment = instalment
        clawback.status = ClawbackStatus.ACTIVE.value
        clawback.approved_by = actor_id
        clawback.save(update_fields=["instalment", "status", "approved_by"])
    audit.record(actor_id, "payroll.clawback.approved", entity="clawback", entity_id=str(clawback.id))
    return clawback


def cancel_clawback(clawback_id, actor_id) -> ClawbackObligation:
    """Forgive a pending/active clawback: correct the source payslip's settled baseline to the
    recomputed entitlement (so it is not re-detected) and recover nothing further."""
    with transaction.atomic():
        clawback = ClawbackObligation.objects.select_for_update().filter(id=clawback_id).first()
        if clawback is None:
            raise PayrollError("clawback not found", 404)
        if clawback.status not in (ClawbackStatus.PENDING_APPROVAL.value, ClawbackStatus.ACTIVE.value):
            raise PayrollError("only a pending or active clawback can be cancelled", 409)
        source = Payslip.objects.select_for_update().filter(id=clawback.source_payslip_id).select_related("pay_group").first()
        if source is not None:
            source.settled_entitlement = engine.shadow_entitlement(
                source.employee_id, source.pay_group, source.period_start, source.period_end)
            source.save(update_fields=["settled_entitlement"])
        clawback.status = ClawbackStatus.CANCELLED.value
        clawback.save(update_fields=["status"])
    audit.record(actor_id, "payroll.clawback.cancelled", entity="clawback", entity_id=str(clawback.id))
    return clawback


def salary_fields(params) -> dict:
    return dict(
        employee_id=params.employee_id, effective_from=params.effective_from,
        effective_to=params.effective_to, structure_id=params.structure_id,
        pay_group_id=params.pay_group_id, basis=params.basis, payment_method=params.payment_method,
        amount=params.amount, overrides=params.overrides, currency=params.currency,
    )


def create_salary(params: CreateSalaryParams) -> EmployeeSalary:
    if EmployeeSalary.objects.filter(
        employee_id=params.employee_id, effective_from=params.effective_from
    ).exists():
        raise PayrollError("a salary with that effective date already exists for the employee", 409)
    sal = EmployeeSalary.objects.create(**salary_fields(params))
    audit.record(params.actor_id, "payroll.salary.created", entity="salary", entity_id=str(sal.id))
    return sal


def update_salary(params: UpdateSalaryParams) -> EmployeeSalary:
    sal = queries.salary(params.salary_id)
    if sal is None:
        raise PayrollError("salary not found", 404)
    for field, value in salary_fields(params).items():
        setattr(sal, field, value)
    sal.save()
    audit.record(params.actor_id, "payroll.salary.updated", entity="salary", entity_id=str(sal.id))
    return sal


def create_run(params: CreateRunParams) -> PayRun:
    group = queries.pay_group(params.pay_group_id)
    if group is None:
        raise PayrollError("pay group not found", 404)
    if PayRun.objects.filter(pay_group=group, period_start=params.period_start).exists():
        raise PayrollError("a run for that pay group and period already exists", 409)
    run = PayRun.objects.create(
        pay_group=group, period_start=params.period_start, period_end=params.period_end,
        created_by=params.actor_id, number=numbering.next_number("payroll_run"),
    )
    audit.record(params.actor_id, "payroll.run.created", entity="payrun", entity_id=str(run.id))
    return run


def compute_run(run: PayRun, actor_id) -> tuple[PayRun, list]:
    """Compute a payslip for every member of a draft run. Per-employee savepoint: a member whose
    compute raises is skipped (left without a payslip), not aborting the batch. Returns (run, failed)."""
    if run.status != PayRunStatus.DRAFT:
        raise PayrollError("only a draft run can be computed", 409)
    run.payslips.all().delete()
    failed, count = [], 0
    gross = deductions = net = Decimal(0)
    for sal in queries.run_members(run):
        try:
            with transaction.atomic():
                slip = engine.compute_payslip(sal.employee_id, run.pay_group, run.period_start, run.period_end)
                slip.pay_run = run
                slip.payment_method = sal.payment_method
                slip.save(update_fields=["pay_run", "payment_method"])
        except DomainError:
            failed.append(sal.employee_id)
            continue
        count += 1
        gross += slip.gross
        deductions += slip.total_deductions
        net += slip.net
    run.employee_count = count
    run.gross, run.total_deductions, run.net = gross, deductions, net
    run.save(update_fields=["employee_count", "gross", "total_deductions", "net"])
    audit.record(actor_id, "payroll.run.computed", entity="payrun", entity_id=str(run.id))
    return run, failed


def submit_run(run: PayRun, actor_id) -> PayRun:
    """Submit a draft run for approval. Blocks if a member is uncomputed, or is a bank-transfer
    payee with no approved account (cash/cheque payees pass — a joiner can be paid in cash)."""
    if run.status != PayRunStatus.DRAFT:
        raise PayrollError("only a draft run can be submitted", 409)
    members = queries.run_members(run)
    slip_by_emp = {p.employee_id: p for p in run.payslips.all()}
    if any(sal.employee_id not in slip_by_emp for sal in members):
        raise PayrollError("compute the run before submitting — some members have no payslip", 409)
    pay = capabilities.get(EmployeePayDetails, optional=True)
    unbanked = []
    for sal in members:
        if slip_by_emp[sal.employee_id].payment_method != PaymentMethod.BANK_TRANSFER:
            continue
        details = pay.get(sal.employee_id) if pay else None
        if details is None or not details.accounts:
            unbanked.append(sal.employee_id)
    if unbanked:
        raise PayrollError("some bank-transfer members have no approved bank account", 422)
    request = workflow.submit(
        "payroll.run",
        entity_type="payroll.run",
        entity_id=run.id,
        submitted_by=actor_id,
        context={
            "pay_group_code": run.pay_group.code,
            "period_start": run.period_start.isoformat(),
            "period_end": run.period_end.isoformat(),
            "employee_count": run.employee_count,
        },
    )
    run.approval_request_id = request.id
    run.status = PayRunStatus.PENDING_APPROVAL.value
    run.save(update_fields=["approval_request_id", "status"])
    audit.record(actor_id, "payroll.run.submitted", entity="payrun", entity_id=str(run.id))
    return run


def recover_loans(slip) -> None:
    """Finalize each loan-recovery line on a paid payslip: collect min(scheduled, live balance) —
    reconciling against the current balance, since compute may have read a stale one across
    overlapping unpaid runs — decrement the loan, close it at zero, and adjust the line + payslip
    totals if the collected amount came out lower."""
    changed = False
    for line in slip.lines.filter(component_code="loan").order_by("component_version_id", "id"):
        loan_id = line.resolved_config.get("loan_id")
        loan = (
            EmployeeLoan.objects.filter(id=loan_id, status=LoanStatus.ACTIVE.value).select_for_update().first()
            if loan_id else None
        )
        # A loan closed (forgiven) between compute and pay → collect nothing and zero the line, so the
        # employee isn't docked for a loan an admin cancelled (refunds to net); never mutate a closed loan.
        collected = min(line.amount, loan.balance) if loan is not None else Decimal(0)
        if collected != line.amount:
            line.amount = collected
            line.save(update_fields=["amount"])
            changed = True
        if loan is not None:
            loan.balance -= collected
            if loan.balance <= Decimal(0):
                loan.balance = Decimal(0)
                loan.status = LoanStatus.CLOSED.value
            loan.save(update_fields=["balance", "status"])
    if changed:
        deductions = sum((line.amount for line in slip.lines.all() if line.kind == ComponentKind.DEDUCTION), Decimal(0))
        slip.total_deductions = deductions
        slip.net = slip.gross - deductions
        slip.save(update_fields=["total_deductions", "net"])


def settle_arrears(slip) -> None:
    """Finalize a paid payslip's arrears line: re-diff each source against its live settled baseline
    (so overlapping unpaid runs don't double-pay), pay at most the approved per-source delta (a
    further back-date between approval and payment is picked up by a later run, not paid beyond what
    was approved), shrink the line to the total paid + fix the payslip totals, and settle each source
    by exactly what it paid (remainder stays owed)."""
    line = slip.lines.filter(component_code="arrears").first()
    if line is None:
        return
    new_total = Decimal(0)
    records = []
    for record in line.resolved_config.get("arrears", []):
        source = Payslip.objects.filter(id=record["source_payslip_id"]).select_for_update().first()
        if source is None:
            continue
        shadow = engine.shadow_entitlement(source.employee_id, source.pay_group, source.period_start, source.period_end)
        baseline = source.settled_entitlement if source.settled_entitlement is not None else engine.entitlement_of(source)
        paid = min(max(shadow - baseline, Decimal(0)), Decimal(record["delta"]))  # never exceed the approved delta
        new_total += paid
        source.settled_entitlement = baseline + paid  # settle only what was paid; remainder carries forward
        source.save(update_fields=["settled_entitlement"])
        records.append({**record, "paid": str(paid)})
    if new_total != line.amount:
        line.amount = new_total
        line.resolved_config = {"arrears": records}
        line.save(update_fields=["amount", "resolved_config"])
        earnings = sum((ln.amount for ln in slip.lines.all() if ln.kind == ComponentKind.EARNING), Decimal(0))
        deductions = sum((ln.amount for ln in slip.lines.all() if ln.kind == ComponentKind.DEDUCTION), Decimal(0))
        slip.gross = earnings
        slip.total_deductions = deductions
        slip.net = earnings - deductions
        slip.save(update_fields=["gross", "total_deductions", "net"])


def recover_carryforward(slip) -> None:
    """Finalize each carry-forward recovery line on a paid payslip: reduce open ledger rows FIFO by
    what is collectable against the live balances (reconciled, since compute may have read a stale
    total across overlapping unpaid runs), close rows at zero, and shrink the line + payslip totals
    if less than the computed amount was still owed."""
    changed = False
    for line in slip.lines.filter(component_code="carryforward"):
        rows = list(
            DeductionCarryForward.objects.filter(
                employee_id=slip.employee_id, status=CarryForwardStatus.OPEN.value, balance__gt=0
            ).select_for_update().order_by("created_at")
        )
        collected = min(line.amount, sum((row.balance for row in rows), Decimal(0)))
        remaining = collected
        for row in rows:
            if remaining <= Decimal(0):
                break
            take = min(row.balance, remaining)
            row.balance -= take
            if row.balance <= Decimal(0):
                row.balance = Decimal(0)
                row.status = CarryForwardStatus.CLOSED.value
            row.save(update_fields=["balance", "status"])
            remaining -= take
        if collected != line.amount:
            line.amount = collected
            line.save(update_fields=["amount"])
            changed = True
    if changed:
        deductions = sum((line.amount for line in slip.lines.all() if line.kind == ComponentKind.DEDUCTION), Decimal(0))
        slip.total_deductions = deductions
        slip.net = slip.gross - deductions
        slip.save(update_fields=["total_deductions", "net"])


def recover_clawback(slip) -> None:
    """Finalize each clawback-recovery line on a paid payslip: collect at most the LIVE overpayment
    (baseline − recomputed shadow), reconciled against the obligation balance across overlapping
    unpaid runs — the mirror of settle_arrears' cap, so a clawback never docks wages beyond what is
    still owed. Lower the source's settled baseline by what was recovered (so it is not re-detected),
    close the obligation when fully recovered OR the overpayment is exhausted (e.g. a reversed cut),
    and shrink the line + payslip totals if less was collectable. Deterministic lock order (by line
    id) across concurrent runs, like recover_loans."""
    changed = False
    for line in slip.lines.filter(component_code="clawback").order_by("id"):
        clawback_id = line.resolved_config.get("clawback_id")
        clawback = (
            ClawbackObligation.objects.filter(id=clawback_id, status=ClawbackStatus.ACTIVE.value).select_for_update().first()
            if clawback_id else None
        )
        collected = Decimal(0)
        source = (
            Payslip.objects.select_for_update().filter(id=clawback.source_payslip_id).select_related("pay_group").first()
            if clawback is not None else None
        )
        if clawback is not None and source is not None:
            baseline = source.settled_entitlement if source.settled_entitlement is not None else engine.entitlement_of(source)
            shadow = engine.shadow_entitlement(source.employee_id, source.pay_group, source.period_start, source.period_end)
            room = max(baseline - shadow, Decimal(0))  # the overpayment still owed, recomputed now
            collected = min(line.amount, clawback.balance, room)
            if collected > Decimal(0):
                clawback.balance -= collected
                source.settled_entitlement = baseline - collected
                source.save(update_fields=["settled_entitlement"])
            if clawback.balance <= Decimal(0) or room - collected <= Decimal(0):
                clawback.balance = max(clawback.balance, Decimal(0))
                clawback.status = ClawbackStatus.CLOSED.value
            clawback.save(update_fields=["balance", "status"])
        if collected != line.amount:
            line.amount = collected
            line.save(update_fields=["amount"])
            changed = True
    if changed:
        deductions = sum((line.amount for line in slip.lines.all() if line.kind == ComponentKind.DEDUCTION), Decimal(0))
        slip.total_deductions = deductions
        slip.net = slip.gross - deductions
        slip.save(update_fields=["total_deductions", "net"])


def defer_deductions(slip) -> None:
    """Record each deferred structure-deduction amount on a paid payslip into the carry-forward ledger."""
    for line in slip.lines.filter(kind=ComponentKind.DEDUCTION.value):
        if line.component_code in ("loan", "arrears", "carryforward", "clawback"):
            continue
        deferred = line.resolved_config.get("deferred")
        if not deferred or Decimal(deferred) <= Decimal(0):
            continue
        amount = Decimal(deferred)
        DeductionCarryForward.objects.create(
            employee_id=slip.employee_id, component_code=line.component_code, source_payslip_id=slip.id,
            original_amount=amount, balance=amount, status=CarryForwardStatus.OPEN.value,
        )


def mark_paid(run: PayRun, actor_id) -> PayRun:
    """Mark an approved run paid: number payslips (gapless, idempotent), lock them, emit completed.
    Locks the run row so two concurrent calls can't both transition and double-emit the event."""
    if run.status == PayRunStatus.PAID:
        return run
    with transaction.atomic():
        run = PayRun.objects.select_for_update().get(id=run.id)
        if run.status == PayRunStatus.PAID:
            return run
        if run.status != PayRunStatus.APPROVED:
            raise PayrollError("only an approved run can be marked paid", 409)
        for slip in run.payslips.all().order_by("employee_id"):  # deterministic loan-lock order across runs
            if not slip.number:
                slip.number = numbering.next_number("payslip", key=f"{run.id}:{slip.employee_id}")
            slip.status = PayslipStatus.PAID.value
            slip.save(update_fields=["number", "status"])
            recover_loans(slip)
            settle_arrears(slip)
            recover_carryforward(slip)
            recover_clawback(slip)
            defer_deductions(slip)
        # Re-aggregate run totals in case a loan line was reconciled down at pay time.
        run.gross = sum((p.gross for p in run.payslips.all()), Decimal(0))
        run.total_deductions = sum((p.total_deductions for p in run.payslips.all()), Decimal(0))
        run.net = run.gross - run.total_deductions
        run.status = PayRunStatus.PAID.value
        run.paid_at = timezone.now()
        run.save(update_fields=["status", "paid_at", "gross", "total_deductions", "net"])
    events.publish("payroll.run.completed", _run_completed_payload(run), producer="payroll")
    audit.record(actor_id, "payroll.run.paid", entity="payrun", entity_id=str(run.id))
    return run


def _run_completed_payload(run: PayRun) -> dict:
    """Dept-totals accrual payload (spec p12): the ledger consumer posts the salary journal from this.

    Debits (Σdept gross + Σemployer_contributions) equal credits (Σemployee deductions +
    Σemployer_liabilities + net_pay) by construction, since net = gross − deductions per slip and
    employer_liabilities mirror the contribution lines.
    """
    provider = capabilities.get(EmployeeProvider, optional=True)
    dept: dict[str, dict] = {}
    deductions: dict[str, Decimal] = {}
    employer: dict[str, Decimal] = {}
    net_pay = Decimal(0)
    currency = "PKR"
    for slip in run.payslips.prefetch_related("lines"):
        currency = slip.currency
        info = provider.get(slip.employee_id) if provider else None
        key = str(info.org_unit_id) if info and info.org_unit_id else ""
        emp_contrib = sum(
            (ln.amount for ln in slip.lines.all() if ln.kind == ComponentKind.EMPLOYER_CONTRIBUTION.value),
            Decimal(0),
        )
        bucket = dept.setdefault(key, {"gross": Decimal(0), "employer_contributions": Decimal(0)})
        bucket["gross"] += slip.gross
        bucket["employer_contributions"] += emp_contrib
        net_pay += slip.net
        for ln in slip.lines.all():
            if ln.kind == ComponentKind.DEDUCTION.value:
                deductions[ln.component_code] = deductions.get(ln.component_code, Decimal(0)) + ln.amount
            elif ln.kind == ComponentKind.EMPLOYER_CONTRIBUTION.value:
                employer[ln.component_code] = employer.get(ln.component_code, Decimal(0)) + ln.amount
    return {
        "version": 2,
        "company_id": None,
        "run_id": str(run.id),
        "pay_group_id": str(run.pay_group_id),
        "period": {"start": run.period_start.isoformat(), "end": run.period_end.isoformat()},
        "pay_date": run.paid_at.date().isoformat() if run.paid_at else None,
        "currency": currency,
        "departments": [
            {"department_id": k or None, "gross": str(v["gross"]),
             "employer_contributions": str(v["employer_contributions"])}
            for k, v in sorted(dept.items())
        ],
        "deductions": [{"code": c, "amount": str(a)} for c, a in sorted(deductions.items())],
        "employer_liabilities": [{"code": c, "amount": str(a)} for c, a in sorted(employer.items())],
        "net_pay": str(net_pay),
    }


def reverse_run(run: PayRun, actor_id) -> PayRun:
    """Void a paid run and emit payroll.run.reversed so the ledger reverses its salary journal.
    Locks the run row so concurrent calls can't double-emit."""
    if run.status == PayRunStatus.REVERSED:
        return run
    with transaction.atomic():
        run = PayRun.objects.select_for_update().get(id=run.id)
        if run.status == PayRunStatus.REVERSED:
            return run
        if run.status != PayRunStatus.PAID:
            raise PayrollError("only a paid run can be reversed", 409)
        run.status = PayRunStatus.REVERSED.value
        run.save(update_fields=["status"])
    events.publish(
        "payroll.run.reversed",
        {"version": 2, "run_id": str(run.id), "pay_group_id": str(run.pay_group_id)},
        producer="payroll",
    )
    audit.record(actor_id, "payroll.run.reversed", entity="payrun", entity_id=str(run.id))
    return run


def _write_slabs(rule_set, slabs):
    rule_set.slabs.all().delete()
    for slab in slabs:
        TaxSlab.objects.create(rule_set=rule_set, lower=slab.lower, base_tax=slab.base_tax,
                               rate=slab.rate, order=slab.order)


def _validate_rule_set(data) -> None:
    from easybiz.modules.payroll.enums import TaxMethod
    if data.periods_per_year < 1:
        raise PayrollError("periods_per_year must be at least 1", 422)
    if data.method not in {m.value for m in TaxMethod}:
        raise PayrollError(f"unknown tax method {data.method!r}", 422)


def create_tax_rule_set(actor_id, data) -> TaxRuleSet:
    _validate_rule_set(data)
    with transaction.atomic():
        rs = TaxRuleSet.objects.create(
            country=data.country, tax_year_start=data.tax_year_start, tax_year_end=data.tax_year_end,
            method=data.method, periods_per_year=data.periods_per_year, surcharge_rate=data.surcharge_rate,
            surcharge_threshold=data.surcharge_threshold, rounding=data.rounding, note=data.note)
        _write_slabs(rs, data.slabs)
    audit.record(actor_id, "payroll.tax.rule_set_created", entity="tax_rule_set", entity_id=str(rs.id))
    return rs


def update_tax_rule_set(actor_id, rule_set_id, data) -> TaxRuleSet:
    _validate_rule_set(data)
    rs = TaxRuleSet.objects.filter(id=rule_set_id).first()
    if rs is None:
        raise PayrollError("tax rule set not found", 404)
    with transaction.atomic():
        for field in ("country", "tax_year_start", "tax_year_end", "method", "periods_per_year",
                      "surcharge_rate", "surcharge_threshold", "rounding", "note"):
            setattr(rs, field, getattr(data, field))
        rs.save()
        _write_slabs(rs, data.slabs)
    audit.record(actor_id, "payroll.tax.rule_set_updated", entity="tax_rule_set", entity_id=str(rs.id))
    return rs


def activate_tax_rule_set(actor_id, rule_set_id) -> TaxRuleSet:
    rs = TaxRuleSet.objects.filter(id=rule_set_id).first()
    if rs is None:
        raise PayrollError("tax rule set not found", 404)
    with transaction.atomic():
        # Only one active rule set per country, else active_tax_rule_set sees ambiguity and skips tax.
        TaxRuleSet.objects.filter(country=rs.country, active=True).exclude(id=rs.id).update(active=False)
        rs.active = True
        rs.save(update_fields=["active"])
    audit.record(actor_id, "payroll.tax.rule_set_activated", entity="tax_rule_set", entity_id=str(rs.id))
    return rs


def _scheme_fields(data) -> dict:
    from easybiz.modules.payroll.enums import StatutoryBase
    if data.base not in {b.value for b in StatutoryBase}:
        raise PayrollError(f"unknown statutory base {data.base!r}", 422)
    return dict(code=data.code, name=data.name, enabled=data.enabled, base=data.base,
                base_amount=data.base_amount, employee_rate=data.employee_rate, employer_rate=data.employer_rate,
                employee_ceiling=data.employee_ceiling, employer_ceiling=data.employer_ceiling,
                effective_from=data.effective_from, effective_to=data.effective_to, note=data.note)


def create_statutory_scheme(actor_id, data) -> StatutoryScheme:
    """Create an effective-dated scheme version; a rate/base change is a new version, never an overwrite."""
    if StatutoryScheme.objects.filter(code=data.code, effective_from=data.effective_from).exists():
        raise PayrollError(f"scheme {data.code!r} already has a version from {data.effective_from}", 409)
    scheme = StatutoryScheme.objects.create(**_scheme_fields(data))
    audit.record(actor_id, "payroll.tax.scheme_created", entity="statutory_scheme", entity_id=str(scheme.id))
    return scheme


def update_statutory_scheme(actor_id, scheme_id, data) -> StatutoryScheme:
    scheme = StatutoryScheme.objects.filter(id=scheme_id).first()
    if scheme is None:
        raise PayrollError("statutory scheme version not found", 404)
    for field, value in _scheme_fields(data).items():
        setattr(scheme, field, value)
    scheme.save()
    audit.record(actor_id, "payroll.tax.scheme_updated", entity="statutory_scheme", entity_id=str(scheme.id))
    return scheme


def delete_statutory_scheme(actor_id, scheme_id) -> None:
    scheme = StatutoryScheme.objects.filter(id=scheme_id).first()
    if scheme is None:
        raise PayrollError("statutory scheme version not found", 404)
    scheme.delete()
    audit.record(actor_id, "payroll.tax.scheme_deleted", entity="statutory_scheme", entity_id=str(scheme_id))
