import logging
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import UUID
from zlib import crc32

from django.db import connection, transaction
from django.db.models import Q

from easybiz.core.contracts import EmployeeProvider, LeaveProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.payroll import formula
from easybiz.modules.payroll.enums import ComponentKind, ComponentMethod, LoanStatus, PayslipStatus, ProrationMethod
from easybiz.modules.payroll.errors import PayrollError
from easybiz.modules.payroll.models import (
    EmployeeLoan,
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayrollInput,
    Payslip,
    PayslipLine,
)

logger = logging.getLogger(__name__)

CENTS = Decimal("0.0001")  # full storage precision; the diagnostic formula_result keeps this


def money(amount: Decimal, quantum: Decimal = CENTS) -> Decimal:
    """Quantize to the given currency step with payroll's ROUND_HALF_UP convention (never banker's)."""
    return amount.quantize(quantum, rounding=ROUND_HALF_UP)


def component_deps(method: str, config: dict, codes: set[str]) -> set[str]:
    """The other component codes a component depends on (for cycle detection / ordering)."""
    if method == ComponentMethod.PERCENT:
        return set(config.get("of", [])) & codes
    if method == ComponentMethod.FORMULA:
        return formula.variables(config.get("formula", "")) & codes
    return set()


def _covers(as_of: date) -> Q:
    return Q(effective_from__lte=as_of) & (Q(effective_to__isnull=True) | Q(effective_to__gte=as_of))


def effective(rows, as_of: date):
    """The row whose effective window covers ``as_of`` (latest start wins); None if none covers it."""
    return rows.filter(_covers(as_of)).order_by("-effective_from").first()


def divisor_days(proration: str, period_start: date, period_end: date) -> Decimal:
    if proration == ProrationMethod.FIXED_26:
        return Decimal(26)
    if proration == ProrationMethod.FIXED_30:
        return Decimal(30)
    return Decimal((period_end - period_start).days + 1)  # calendar_days


def service_days(hire: date, termination, period_start: date, period_end: date) -> int:
    start = max(hire, period_start)
    end = min(termination or period_end, period_end)
    return (end - start).days + 1 if end >= start else 0


def resolve_components(salary, as_of: date) -> list[dict]:
    """The ordered components for a salary: structure components merged with employee overrides,
    each resolved to its effective PayComponent version; codes with no effective version are skipped."""
    specs: list[dict] = []
    structure_rows = list(salary.structure.components.all()) if salary.structure else []
    # Batch-resolve every code's effective version in one query (ordered newest-first per code)
    # instead of a query per component; first row seen for a code is the one covering as_of.
    chosen: dict[str, PayComponent] = {}
    for version in PayComponent.objects.filter(
        _covers(as_of), code__in=[sc.component_code for sc in structure_rows]
    ).order_by("code", "-effective_from"):
        chosen.setdefault(version.code, version)
    for sc in structure_rows:
        component = chosen.get(sc.component_code)
        if component is None:
            logger.warning("payroll: component %s skipped — no effective version at %s", sc.component_code, as_of)
            continue
        config = {**component.config, **sc.config_override, **salary.overrides.get(sc.component_code, {})}
        specs.append(
            {
                "code": component.code,
                "version_id": component.id,
                "kind": component.kind,
                "method": component.method,
                "prorated": component.prorated,
                "shown": component.shown_on_payslip,
                "limits": component.limits,
                "config": config,
            }
        )
    return specs


def apply_limits(amount: Decimal, limits: dict) -> Decimal:
    if "min" in limits:
        amount = max(amount, Decimal(str(limits["min"])))
    if "max" in limits:
        amount = min(amount, Decimal(str(limits["max"])))
    if "rounding" in limits:
        amount = amount.quantize(Decimal(str(limits["rounding"])), rounding=ROUND_HALF_UP)
    return amount


def compute_amount(spec: dict, namespace: dict, inputs: dict) -> tuple[Decimal, dict, str, Decimal | None]:
    """Return (amount, inputs_used, formula_text, formula_result) for a component, pre-proration.
    A malformed config (missing key, non-numeric amount) raises PayrollError — never a raw
    KeyError/InvalidOperation — so compute_run flags the member instead of aborting the batch."""
    method, config = spec["method"], spec["config"]
    try:
        if method == ComponentMethod.FIXED:
            return Decimal(str(config["amount"])), {}, "", None
        if method == ComponentMethod.PERCENT:
            of = config.get("of", [])
            used = {code: namespace.get(code, Decimal(0)) for code in of}
            base = sum(used.values(), Decimal(0))
            return (Decimal(str(config["percent"])) / 100) * base, {"of": {k: str(v) for k, v in used.items()}}, "", None
        if method == ComponentMethod.FORMULA:
            text = config["formula"]
            result = formula.evaluate(text, namespace)  # FormulaError (a DomainError) passes through
            used = {name: str(namespace[name]) for name in formula.variables(text) if name in namespace}
            return result, used, text, result
        if method == ComponentMethod.QUANTITY_RATE:
            code = config["quantity_input"]
            qty = inputs.get(code, Decimal(0))
            return Decimal(str(config["rate"])) * qty, {code: str(qty)}, "", None
        if method == ComponentMethod.ENTERED:
            code = config["input"]
            qty = inputs.get(code, Decimal(0))
            return qty, {code: str(qty)}, "", None
    except (KeyError, InvalidOperation, TypeError, ValueError) as exc:
        raise PayrollError(f"invalid config for component {spec['code']!r}: {exc}") from exc
    raise PayrollError(f"unknown component method: {method}")


def prepare_calc(employee_id: UUID, pay_group: PayGroup, period_start: date, period_end: date):
    """Resolve effective salary/components/inputs + proration factor + LOP for the period, and
    evaluate components in dependency order to their un-prorated amounts. Pure (no writes).
    Returns (computed, order, factor, as_of, salary) — the inputs build_result needs."""
    provider = capabilities.get(EmployeeProvider)
    emp = provider.get(employee_id)
    if emp is None:
        raise PayrollError("employee not found")

    as_of = max(period_start, emp.hire_date)
    salary = effective(EmployeeSalary.objects.filter(employee_id=employee_id), as_of)
    if salary is None:
        raise PayrollError("no effective salary for the period")

    specs = resolve_components(salary, as_of)
    by_code = {s["code"]: s for s in specs}

    inputs: dict[str, Decimal] = {}
    for row in PayrollInput.objects.filter(
        employee_id=employee_id, work_date__gte=period_start, work_date__lte=period_end
    ):
        inputs[row.input_code] = inputs.get(row.input_code, Decimal(0)) + row.quantity

    divisor = divisor_days(pay_group.proration, period_start, period_end)
    worked = service_days(emp.hire_date, emp.termination_date, period_start, period_end)
    full_period = emp.hire_date <= period_start and (emp.termination_date is None or emp.termination_date >= period_end)
    factor = Decimal(1) if full_period else min(Decimal(worked) / divisor if divisor else Decimal(0), Decimal(1))

    leave = capabilities.get(LeaveProvider, optional=True)
    period_working_days = max(leave.working_days(period_start, period_end) if leave else divisor, Decimal(1))
    lop_days = Decimal(0)
    if leave:
        lop_days = leave.unpaid_leave_days(
            employee_id, max(period_start, emp.hire_date), min(period_end, emp.termination_date or period_end)
        )
    lop_days = min(lop_days, period_working_days)

    namespace: dict = {
        "days_in_service": Decimal(worked),
        "grade": emp.grade or "",
        "worker_type": emp.worker_type,
        "work_province": emp.work_province,
        "status": emp.status,
        "divisor_days": divisor,
        "hours_per_day": pay_group.hours_per_day,
        "salary_amount": salary.amount,
        "lop_days": lop_days,
        "period_working_days": period_working_days,
        **inputs,
    }
    order = formula.topological_order(
        {code: component_deps(s["method"], s["config"], set(by_code)) for code, s in by_code.items()}
    )
    computed: dict[str, dict] = {}
    for code in order:
        spec = by_code[code]
        amount, used, text, result = compute_amount(spec, namespace, inputs)
        amount = apply_limits(amount, spec["limits"])
        namespace[code] = amount  # dependents see the un-prorated amount
        computed[code] = {"spec": spec, "amount": amount, "used": used, "formula": text, "result": result}
    return computed, order, factor, as_of, salary


def build_result(computed: dict, order: list, factor: Decimal, pay_group: PayGroup, active_loans: list, as_of: date):
    """The base payslip's lines + gross/deductions/net from a prepared calc. Pure (no writes; it does
    read the loan marker). With an empty `active_loans` the loan block is skipped — the arrears shadow
    uses that to get a period's entitlement (earnings − mandatory deductions, no loans, no arrears)."""
    lines = []
    for sequence, code in enumerate(order):
        c = computed[code]
        spec = c["spec"]
        amount = (c["amount"] * factor) if spec["prorated"] else c["amount"]
        lines.append({
            "seq": sequence, "code": code, "version_id": spec["version_id"], "kind": spec["kind"],
            "method": spec["method"], "amount": money(amount, pay_group.rounding), "prorated": spec["prorated"],
            "inputs": c["used"], "formula": c["formula"],
            "formula_result": money(c["result"]) if c["result"] is not None else None,
            "resolved_config": spec["config"], "shown": spec["shown"],
        })

    gross = sum((l["amount"] for l in lines if l["kind"] == ComponentKind.EARNING), Decimal(0))
    # Net floor: cap each structure deduction (in sequence) at the earnings still available.
    available = gross
    for line in lines:
        if line["kind"] == ComponentKind.DEDUCTION:
            line["amount"] = min(line["amount"], max(available, Decimal(0)))
            available -= line["amount"]

    if active_loans:
        marker = effective(PayComponent.objects.filter(code="loan"), as_of)
        if marker is None:
            raise PayrollError("loan recovery component not seeded")
        mandatory = sum((l["amount"] for l in lines if l["kind"] == ComponentKind.DEDUCTION), Decimal(0))
        cap = money(pay_group.max_deduction_pct * gross, pay_group.rounding)
        cap_room = min(max(cap - mandatory, Decimal(0)), gross - mandatory)
        seq = len(order)
        for loan in active_loans:
            collect = money(min(loan.installment, loan.balance, cap_room), pay_group.rounding)
            if collect <= Decimal(0):
                continue
            lines.append({
                "seq": seq, "code": "loan", "version_id": marker.id, "kind": ComponentKind.DEDUCTION.value,
                "method": marker.method, "amount": collect, "prorated": False, "inputs": {}, "formula": "",
                "formula_result": None,
                "resolved_config": {"loan_id": str(loan.id), "loan_number": loan.number, "balance_before": str(loan.balance)},
                "shown": True,
            })
            cap_room -= collect
            seq += 1

    deductions = sum((l["amount"] for l in lines if l["kind"] == ComponentKind.DEDUCTION), Decimal(0))
    return lines, gross, deductions, gross - deductions


def shadow_entitlement(employee_id: UUID, pay_group: PayGroup, period_start: date, period_end: date) -> Decimal:
    """A period's entitlement (earnings − mandatory deductions, NO loans/arrears) recomputed under
    the current effective config/data. Never persists — the arrears diff's 'what it should be'."""
    computed, order, factor, as_of, _salary = prepare_calc(employee_id, pay_group, period_start, period_end)
    _lines, _gross, _deductions, net = build_result(computed, order, factor, pay_group, [], as_of)
    return net


def entitlement_of(payslip) -> Decimal:
    """The entitlement a stored payslip actually recorded: its lines excluding loan + arrears
    (earnings positive, mandatory deductions negative) — the arrears diff's 'what was paid'."""
    total = Decimal(0)
    for line in payslip.lines.all():
        if line.component_code in ("loan", "arrears"):
            continue
        total += line.amount if line.kind == ComponentKind.EARNING else -line.amount
    return total


def arrears_for(employee_id: UUID, period_start: date, as_of: date):
    """Back-dated arrears owed from the employee's earlier PAID periods (12-month lookback): the
    positive diff between each period's entitlement recomputed now and its settled baseline.
    Returns (records, total). Reads only — settlement happens at mark_paid."""
    cutoff = period_start - timedelta(days=366)
    records: list[dict] = []
    total = Decimal(0)
    sources = Payslip.objects.filter(
        employee_id=employee_id, status=PayslipStatus.PAID.value,
        period_start__lt=period_start, period_start__gte=cutoff,
    ).select_related("pay_group")
    for src in sources:
        shadow = shadow_entitlement(employee_id, src.pay_group, src.period_start, src.period_end)
        baseline = src.settled_entitlement if src.settled_entitlement is not None else entitlement_of(src)
        delta = shadow - baseline
        if delta > Decimal(0):
            records.append({
                "source_payslip_id": str(src.id), "period_start": src.period_start.isoformat(),
                "baseline": str(baseline), "shadow": str(shadow), "delta": str(delta),
            })
            total += delta
    return records, total


def compute_payslip(employee_id: UUID, pay_group: PayGroup, period_start: date, period_end: date) -> Payslip:
    """Resolve effective config for the period, evaluate + prorate via build_result, add any
    back-dated arrears, and persist an immutable, self-explaining payslip (replacing the key)."""
    computed, order, factor, as_of, salary = prepare_calc(employee_id, pay_group, period_start, period_end)
    active_loans = list(
        EmployeeLoan.objects.filter(employee_id=employee_id, status=LoanStatus.ACTIVE.value).order_by("created_at", "number")
    )
    with transaction.atomic():
        # Serialize recompute of the same payslip key (there's no row to lock before the first
        # compute, so a transaction-scoped advisory lock is the stable serialization point).
        lock_key = crc32(f"{employee_id}:{pay_group.id}:{period_start.isoformat()}".encode()) - 2**31
        with connection.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(%s)", [lock_key])
        Payslip.objects.filter(
            employee_id=employee_id, pay_group=pay_group, period_start=period_start
        ).delete()
        payslip = Payslip.objects.create(
            employee_id=employee_id, pay_group=pay_group, period_start=period_start,
            period_end=period_end, currency=salary.currency,
        )
        lines, gross, deductions, net = build_result(computed, order, factor, pay_group, active_loans, as_of)
        # Arrears: top up for earlier paid periods whose entitlement has risen (back-dated change).
        arrears_records, arrears_total = arrears_for(employee_id, period_start, as_of)
        if arrears_total > Decimal(0):
            marker = effective(PayComponent.objects.filter(code="arrears"), as_of)
            if marker is None:
                raise PayrollError("arrears component not seeded")
            amount = money(arrears_total, pay_group.rounding)
            lines.append({
                "seq": len(lines), "code": "arrears", "version_id": marker.id, "kind": ComponentKind.EARNING.value,
                "method": marker.method, "amount": amount, "prorated": False, "inputs": {}, "formula": "",
                "formula_result": None, "resolved_config": {"arrears": arrears_records}, "shown": True,
            })
            gross += amount
            net += amount
        for line in lines:
            PayslipLine.objects.create(
                payslip=payslip, sequence=line["seq"], component_code=line["code"],
                component_version_id=line["version_id"], kind=line["kind"], method=line["method"],
                amount=line["amount"], prorated=line["prorated"], inputs=line["inputs"],
                formula=line["formula"], formula_result=line["formula_result"],
                resolved_config=line["resolved_config"], shown_on_payslip=line["shown"],
            )
        payslip.gross = gross
        payslip.total_deductions = deductions
        payslip.net = net
        payslip.save(update_fields=["gross", "total_deductions", "net"])
        return payslip
