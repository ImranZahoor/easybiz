import logging
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID
from zlib import crc32

from django.db import connection, transaction

from easybiz.core.contracts import EmployeeProvider
from easybiz.core.kernel import capabilities
from easybiz.modules.payroll import formula
from easybiz.modules.payroll.commands import PayrollError, component_deps
from easybiz.modules.payroll.enums import ComponentKind, ComponentMethod, ProrationMethod
from easybiz.modules.payroll.models import (
    EmployeeSalary,
    PayComponent,
    PayGroup,
    PayrollInput,
    Payslip,
    PayslipLine,
)

logger = logging.getLogger(__name__)

CENTS = Decimal("0.0001")


def money(amount: Decimal) -> Decimal:
    """Quantize to 4dp with payroll's ROUND_HALF_UP convention (never banker's rounding)."""
    return amount.quantize(CENTS, rounding=ROUND_HALF_UP)


def effective(rows, as_of: date):
    """The row whose effective window covers ``as_of`` (latest start wins); None if none covers it."""
    for row in rows.filter(effective_from__lte=as_of).order_by("-effective_from"):
        if row.effective_to is None or row.effective_to >= as_of:
            return row
    return None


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
    structure_rows = salary.structure.components.all() if salary.structure else []
    for sc in structure_rows:
        component = effective(PayComponent.objects.filter(code=sc.component_code), as_of)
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
    """Return (amount, inputs_used, formula_text, formula_result) for a component, pre-proration."""
    method, config = spec["method"], spec["config"]
    if method == ComponentMethod.FIXED:
        return Decimal(str(config["amount"])), {}, "", None
    if method == ComponentMethod.PERCENT:
        of = config.get("of", [])
        used = {code: namespace.get(code, Decimal(0)) for code in of}
        base = sum(used.values(), Decimal(0))
        return (Decimal(str(config["percent"])) / 100) * base, {"of": {k: str(v) for k, v in used.items()}}, "", None
    if method == ComponentMethod.FORMULA:
        text = config["formula"]
        result = formula.evaluate(text, namespace)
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
    raise PayrollError(f"unknown component method: {method}")


def compute_payslip(employee_id: UUID, pay_group: PayGroup, period_start: date, period_end: date) -> Payslip:
    """Resolve effective config for the period, evaluate components in dependency order, prorate,
    and persist an immutable, self-explaining payslip (replacing any existing one for the key)."""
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

    # Aggregate period inputs by code.
    inputs: dict[str, Decimal] = {}
    for row in PayrollInput.objects.filter(
        employee_id=employee_id, work_date__gte=period_start, work_date__lte=period_end
    ):
        inputs[row.input_code] = inputs.get(row.input_code, Decimal(0)) + row.quantity

    divisor = divisor_days(pay_group.proration, period_start, period_end)
    worked = service_days(emp.hire_date, emp.termination_date, period_start, period_end)
    full_period = emp.hire_date <= period_start and (emp.termination_date is None or emp.termination_date >= period_end)
    # Partial periods prorate by worked/divisor, capped at 1 so a joiner can never out-earn a
    # full-period employee (e.g. 28 worked days on a fixed_26 divisor would otherwise exceed 1).
    factor = Decimal(1) if full_period else min(Decimal(worked) / divisor if divisor else Decimal(0), Decimal(1))

    namespace: dict = {
        "days_in_service": Decimal(worked),
        "grade": emp.grade or "",
        "worker_type": emp.worker_type,
        "work_province": emp.work_province,
        "status": emp.status,
        "divisor_days": divisor,
        "hours_per_day": pay_group.hours_per_day,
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
            employee_id=employee_id,
            pay_group=pay_group,
            period_start=period_start,
            period_end=period_end,
            currency=salary.currency,
        )
        gross = Decimal(0)
        deductions = Decimal(0)
        for sequence, code in enumerate(order):
            c = computed[code]
            spec = c["spec"]
            amount = (c["amount"] * factor) if spec["prorated"] else c["amount"]
            amount = money(amount)
            PayslipLine.objects.create(
                payslip=payslip,
                sequence=sequence,
                component_code=code,
                component_version_id=spec["version_id"],
                kind=spec["kind"],
                method=spec["method"],
                amount=amount,
                prorated=spec["prorated"],
                inputs=c["used"],
                formula=c["formula"],
                formula_result=money(c["result"]) if c["result"] is not None else None,
                resolved_config=spec["config"],
                shown_on_payslip=spec["shown"],
            )
            if spec["kind"] == ComponentKind.EARNING:
                gross += amount
            elif spec["kind"] == ComponentKind.DEDUCTION:
                deductions += amount
        payslip.gross = gross
        payslip.total_deductions = deductions
        payslip.net = gross - deductions
        payslip.save(update_fields=["gross", "total_deductions", "net"])
        return payslip
