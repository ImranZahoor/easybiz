import logging
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import UUID
from zlib import crc32

from django.db import IntegrityError, connection, transaction
from django.db.models import Q

from easybiz.core.contracts import EmployeeProvider, LeaveProvider, PieceworkProvider, WorkedTimeProvider
from easybiz.core.kernel import capabilities
from easybiz.core.numbering import service as numbering
from easybiz.modules.payroll import formula, tax
from easybiz.modules.payroll.enums import (
    CarryForwardStatus,
    ClawbackStatus,
    ComponentKind,
    ComponentMethod,
    LoanStatus,
    PayslipStatus,
    ProrationMethod,
)
from easybiz.modules.payroll.errors import PayrollError
from easybiz.modules.payroll.models import (
    ClawbackObligation,
    DeductionCarryForward,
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

# Defer-priority of engine-generated marker lines (higher defers first under the net floor): the
# carry-forward recovery is most dispensable, then loan recovery; structure deductions default to 100.
CARRYFORWARD_DEFER_PRIORITY = 9999
CLAWBACK_DEFER_PRIORITY = 9500
LOAN_DEFER_PRIORITY = 9000

# Earning/marker codes outside the entitlement baseline: lifecycle markers, and period-actuals the
# shadow recompute can't reproduce — piece pay, make-up, OT premium (pay for this period's logged
# units/hours, not a back-datable entitlement). Statutory employee deductions ({code}_ee) and income
# tax are also outside it. Excluding them keeps entitlement invariant so recompute raises no spurious
# clawback/arrears. Applied in BOTH entitlement_of (stored) and build_result's for_entitlement sum (shadow).
EXCLUDED_FROM_ENTITLEMENT = frozenset(
    {"loan", "arrears", "carryforward", "clawback", "piecework", "piece_makeup", "piece_ot_premium",
     "idle_pay", "income_tax"}
)


def _excluded_from_entitlement(code: str) -> bool:
    return code in EXCLUDED_FROM_ENTITLEMENT or code.endswith("_ee")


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
                "deferrable": component.deferrable,
                "deferral_priority": component.deferral_priority,
                "taxable": component.taxable,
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
    window_start = max(period_start, emp.hire_date)
    window_end = min(period_end, emp.termination_date or period_end)
    lop_days = Decimal(0)
    if leave:
        lop_days = leave.unpaid_leave_days(employee_id, window_start, window_end)

    # Attendance (optional): overtime hours feed the OT component, and scheduled-but-absent days add
    # to LOP. Absent days exclude approved leave (those resolve to status 'leave', not 'absent'), so
    # they don't double-count with the LeaveProvider above. No provider / no data → pay is unchanged.
    attendance = capabilities.get(WorkedTimeProvider, range=">=1.2.0", optional=True)
    if attendance is not None:
        # Attendance is authoritative for overtime when present — it replaces any manual ot_hours
        # input (set unconditionally so the behaviour doesn't depend on the OT value). Only approved
        # overtime is paid; worked-but-unapproved hours earn nothing.
        inputs["ot_hours"] = attendance.approved_overtime_hours(employee_id, window_start, window_end)
        lop_days += attendance.unpaid_absence_days(employee_id, window_start, window_end)

    lop_days = min(lop_days, period_working_days)

    # Piece-rate inputs (optional): piece pay + worked hours feed the make-up / OT-premium FORMULA
    # components. Must be in the namespace BEFORE components evaluate below. Hours come from attendance
    # when present, else the piecework-captured fallback; the minimum wage is the single statutory source.
    from easybiz.modules.payroll import queries  # local: queries imports engine at module load
    piecework = capabilities.get(PieceworkProvider, range=">=1.2.0", optional=True)
    piece_pay = piecework.piece_pay(employee_id, window_start, window_end) if piecework else Decimal(0)
    idle_hours = piecework.idle_hours(employee_id, window_start, window_end) if piecework else Decimal(0)
    # Attendance is the hours source when it has hours for this worker; otherwise fall back to the
    # piecework-captured log (a piece worker may be on an attendance-enabled tenant yet not clock in).
    reg_hours = attendance.worked_hours(employee_id, window_start, window_end) if attendance is not None else Decimal(0)
    ot_hours = inputs.get("ot_hours", Decimal(0))  # approved OT from attendance, when present
    if reg_hours == 0 and piecework is not None:
        reg_hours = piecework.worked_hours(employee_id, window_start, window_end)
        ot_hours = piecework.overtime_hours(employee_id, window_start, window_end) or ot_hours
    if piece_pay > 0 and reg_hours == 0 and ot_hours == 0:
        logger.warning("payroll: piece pay but no worked hours for %s — make-up/OT skipped", employee_id)
    total_hours = reg_hours + ot_hours
    min_wage_period = queries.minimum_wage(as_of)
    if piece_pay > 0 and min_wage_period is None:
        logger.warning("payroll: piece pay for %s but no minimum-wage scheme — make-up skipped", employee_id)
    denom = pay_group.hours_per_day * divisor
    min_wage_hourly = min_wage_period / denom if (min_wage_period and denom) else Decimal(0)
    piece_hourly = piece_pay / total_hours if total_hours else Decimal(0)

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
        "piece_pay": piece_pay,
        "worked_hours": reg_hours,
        "ot_hours": ot_hours,  # guaranteed present (default 0) so the seeded OT formula never errors
        "min_wage_period": min_wage_period or Decimal(0),
        "min_wage_hourly": min_wage_hourly,
        "piece_hourly": piece_hourly,
        "idle_hours": idle_hours,  # non-productive time, paid separately by the idle_pay component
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


def build_result(computed: dict, order: list, factor: Decimal, pay_group: PayGroup, active_loans: list,
                 as_of: date, carry_lines=(), clawbacks=(), extra_earnings=(), statutory=None,
                 for_entitlement: bool = False):
    """The base payslip's lines + gross/deductions/net from a prepared calc. Pure (no writes; it does
    read the loan marker). `active_loans`/`carry_lines`/`clawbacks` empty skips those blocks.
    `extra_earnings` (e.g. arrears) are added as earnings before gross so they feed tax. `statutory`
    (None in the entitlement path) adds income tax + EOBI/PF as mandatory, non-deferrable lines.
    `for_entitlement` returns the timing-invariant entitlement (earnings − non-deferrable deductions):
    no floor deferral, no loans/carry-forward/clawbacks, no statutory, deferrable deductions excluded —
    the arrears shadow's 'what it should be'."""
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
            "deferrable": spec["deferrable"], "priority": spec["deferral_priority"], "taxable": spec["taxable"],
        })
    for extra in extra_earnings:
        lines.append({**extra, "seq": len(lines)})

    # Entitlement (shadow) earnings exclude period-actuals (piece/make-up/OT) so the baseline is
    # reproducible; the real payslip's gross counts every earning.
    earnings = (l for l in lines if l["kind"] == ComponentKind.EARNING
                and not (for_entitlement and _excluded_from_entitlement(l["code"])))
    gross = sum((l["amount"] for l in earnings), Decimal(0))
    # Non-deferrable deductions are taken first, each capped at the earnings still available (net never
    # negative); deferrable ones are left for the floor pass. Entitlement is these only.
    taken_nondef = Decimal(0)
    for line in lines:
        if line["kind"] == ComponentKind.DEDUCTION and not line["deferrable"]:
            line["amount"] = min(line["amount"], max(gross - taken_nondef, Decimal(0)))
            taken_nondef += line["amount"]

    if for_entitlement:
        return lines, gross, taken_nondef, gross - taken_nondef

    # Statutory: income tax + EOBI/PF employee deductions are mandatory + non-deferrable (they reduce
    # net directly, before the loan/floor chain and exempt from both the floor and the pct cap), with
    # the employer contributions recorded as cost lines that never touch net. Excluded from entitlement.
    taken_statutory = statutory_lines(lines, gross, taken_nondef, statutory, pay_group, as_of)

    # Deferrable chain: structure deferrables + carry-forward recovery + loan recoveries, collected in
    # ascending priority (reverse of defer order) out of two pools decremented per line.
    floor = money(pay_group.min_net * factor, pay_group.rounding)
    floor_room = max(gross - taken_nondef - taken_statutory - floor, Decimal(0))
    pct_room = max(money(pay_group.max_deduction_pct * gross, pay_group.rounding) - taken_nondef, Decimal(0))

    chain = [{"kind": "structure", "line": line, "desired": line["amount"], "priority": line["priority"]}
             for line in lines if line["kind"] == ComponentKind.DEDUCTION and line["deferrable"]]
    for carry in carry_lines:
        chain.append({"kind": "carry", "carry": carry, "desired": carry["desired"],
                      "priority": CARRYFORWARD_DEFER_PRIORITY})
    for clawback in clawbacks:
        chain.append({"kind": "clawback", "clawback": clawback, "desired": min(clawback.instalment, clawback.balance),
                      "priority": CLAWBACK_DEFER_PRIORITY})
    for loan in active_loans:
        chain.append({"kind": "loan", "loan": loan, "desired": min(loan.installment, loan.balance),
                      "priority": LOAN_DEFER_PRIORITY})

    appended = []
    seq = len(order)
    for item in sorted(chain, key=lambda i: (i["priority"], i.get("line", {}).get("seq", seq))):
        collected = money(min(item["desired"], floor_room, pct_room), pay_group.rounding)
        floor_room -= collected
        pct_room -= collected
        if item["kind"] == "structure":
            deferred = item["line"]["amount"] - collected
            item["line"]["amount"] = collected
            if deferred > Decimal(0):
                item["line"]["resolved_config"] = {**item["line"]["resolved_config"],
                                                    "deferred": str(deferred), "deferred_component": item["line"]["code"]}
        elif collected > Decimal(0):
            appended.append((item, collected))

    for item, collected in appended:
        if item["kind"] == "carry":
            carry = item["carry"]
            appended_line = {
                "seq": seq, "code": "carryforward", "version_id": carry["version_id"],
                "kind": ComponentKind.DEDUCTION.value, "method": carry["method"], "amount": collected,
                "prorated": False, "inputs": {}, "formula": "", "formula_result": None,
                "resolved_config": {"sources": carry["sources"]}, "shown": True, "deferrable": True,
                "priority": CARRYFORWARD_DEFER_PRIORITY,
            }
        elif item["kind"] == "clawback":
            cb = item["clawback"]
            appended_line = {
                "seq": seq, "code": "clawback", "version_id": marker_id("clawback", as_of),
                "kind": ComponentKind.DEDUCTION.value, "method": ComponentMethod.FIXED.value, "amount": collected,
                "prorated": False, "inputs": {}, "formula": "", "formula_result": None,
                "resolved_config": {"clawback_id": str(cb.id), "clawback_number": cb.number,
                                    "balance_before": str(cb.balance), "source_payslip_id": str(cb.source_payslip_id)},
                "shown": True, "deferrable": True, "priority": CLAWBACK_DEFER_PRIORITY,
            }
        else:
            loan = item["loan"]
            appended_line = {
                "seq": seq, "code": "loan", "version_id": loan_marker(as_of).id,
                "kind": ComponentKind.DEDUCTION.value, "method": ComponentMethod.FIXED.value, "amount": collected,
                "prorated": False, "inputs": {}, "formula": "", "formula_result": None,
                "resolved_config": {"loan_id": str(loan.id), "loan_number": loan.number, "balance_before": str(loan.balance)},
                "shown": True, "deferrable": True, "priority": LOAN_DEFER_PRIORITY,
            }
        lines.append(appended_line)
        seq += 1

    deductions = sum((l["amount"] for l in lines if l["kind"] == ComponentKind.DEDUCTION), Decimal(0))
    return lines, gross, deductions, gross - deductions


def statutory_deduction_line(code: str, amount: Decimal, as_of: date, resolved: dict) -> dict:
    return {
        "seq": 0, "code": code, "version_id": marker_id(code, as_of), "kind": ComponentKind.DEDUCTION.value,
        "method": ComponentMethod.FIXED.value, "amount": amount, "prorated": False, "inputs": {},
        "formula": "", "formula_result": None, "resolved_config": resolved, "shown": True,
        "deferrable": False, "priority": 0, "taxable": False,
    }


def statutory_lines(lines: list, gross: Decimal, taken_nondef: Decimal, statutory, pay_group: PayGroup,
                    as_of: date) -> Decimal:
    """Append income-tax + EOBI/PF employee (deduction) and employer (contribution) lines to `lines`;
    return the employee statutory total taken. No-op when `statutory` is None. Each employee deduction
    is capped at the earnings still available so net never goes negative."""
    if statutory is None:
        return Decimal(0)
    current_taxable = sum((l["amount"] for l in lines if l["kind"] == ComponentKind.EARNING and l.get("taxable")),
                          Decimal(0))
    basic_line = next((l for l in lines if l["code"] == "basic" and l["kind"] == ComponentKind.EARNING), None)
    basic = basic_line["amount"] if basic_line is not None else statutory.get("basic_fallback")
    taken = Decimal(0)

    def take(amount: Decimal) -> Decimal:
        return money(min(amount, max(gross - taken_nondef - taken, Decimal(0))), pay_group.rounding)

    def append(line: dict):
        line["seq"] = len(lines)
        lines.append(line)

    rule_set = statutory.get("rule_set")
    skip_reason = None
    if not statutory.get("monthly"):
        skip_reason = "not computed: pay group is not monthly (v1 computes tax monthly only)"
    elif rule_set is None:
        skip_reason = "not computed: no single active tax rule set covers this period"
    else:
        prior, count, tax_paid = statutory["ytd"]
        amount = take(tax.income_tax(current_taxable, prior, count, tax_paid, rule_set))
        if amount > Decimal(0):
            append(statutory_deduction_line("income_tax", amount, as_of, {"taxable_ytd": str(prior + current_taxable)}))
            taken += amount
    if skip_reason is not None and current_taxable > Decimal(0):
        # Surface the misconfiguration on the payslip (a zero line with a reason) so operators can't
        # mistake an uncomputed tax for a legitimate below-threshold zero.
        append(statutory_deduction_line("income_tax", Decimal(0), as_of, {"skipped": skip_reason}))
    for scheme in statutory.get("schemes", ()):
        employee, employer = tax.scheme_amounts(scheme, basic=basic, gross=gross, taxable=current_taxable)
        employee = take(employee)
        if employee > Decimal(0):
            append(statutory_deduction_line(f"{scheme.code}_ee", employee, as_of, {"scheme": scheme.code}))
            taken += employee
        employer = money(employer, pay_group.rounding)
        if employer > Decimal(0):
            append({
                "code": f"{scheme.code}_er", "version_id": marker_id(f"{scheme.code}_er", as_of),
                "kind": ComponentKind.EMPLOYER_CONTRIBUTION.value, "method": ComponentMethod.FIXED.value,
                "amount": employer, "prorated": False, "inputs": {}, "formula": "", "formula_result": None,
                "resolved_config": {"scheme": scheme.code}, "shown": True, "deferrable": False,
                "priority": 0, "taxable": False,
            })
    return taken


def loan_marker(as_of: date):
    marker = effective(PayComponent.objects.filter(code="loan"), as_of)
    if marker is None:
        raise PayrollError("loan recovery component not seeded")
    return marker


def marker_id(code: str, as_of: date):
    marker = effective(PayComponent.objects.filter(code=code), as_of)
    if marker is None:
        raise PayrollError(f"{code} marker component not seeded")
    return marker.id


def carry_forward_recovery(employee_id: UUID, as_of: date) -> list[dict]:
    """A single carry-forward recovery spec (desired = Σ open balances) for build_result, or empty.
    The ledger balances are read only — recovery is committed at mark_paid, never here."""
    rows = list(
        DeductionCarryForward.objects.filter(
            employee_id=employee_id, status=CarryForwardStatus.OPEN.value, balance__gt=0
        ).order_by("created_at")
    )
    if not rows:
        return []
    marker = effective(PayComponent.objects.filter(code="carryforward"), as_of)
    if marker is None:
        raise PayrollError("carry-forward recovery component not seeded")
    desired = sum((r.balance for r in rows), Decimal(0))
    sources = [{"id": str(r.id), "component_code": r.component_code, "balance": str(r.balance)} for r in rows]
    return [{"version_id": marker.id, "method": marker.method, "desired": desired, "sources": sources}]


def shadow_entitlement(employee_id: UUID, pay_group: PayGroup, period_start: date, period_end: date) -> Decimal:
    """A period's entitlement (earnings − non-deferrable deductions, NO loans/arrears/carry-forward
    and NO deferrable deductions) recomputed under the current effective config/data. Never persists —
    the arrears diff's 'what it should be', invariant to deferral timing."""
    computed, order, factor, as_of, _salary = prepare_calc(employee_id, pay_group, period_start, period_end)
    _lines, _gross, _deductions, net = build_result(computed, order, factor, pay_group, [], as_of, for_entitlement=True)
    return net


def entitlement_of(payslip) -> Decimal:
    """The entitlement a stored payslip recorded: lines excluding the loan/arrears/carry-forward
    markers and any deferrable deduction (earnings positive, non-deferrable deductions negative) —
    the arrears diff's 'what was paid', invariant to deferral timing."""
    earnings = Decimal(0)
    deductions = Decimal(0)
    for line in payslip.lines.all():
        if _excluded_from_entitlement(line.component_code):
            continue  # markers, period-actuals (piece/make-up/OT) and statutory EE deductions are outside the baseline
        if line.kind == ComponentKind.EARNING:
            earnings += line.amount
        elif line.kind == ComponentKind.DEDUCTION and not line.deferrable:
            deductions += line.amount
    # Cap deductions at the included earnings, matching the shadow (build_result's for_entitlement path
    # caps non-deferrable deductions against the same piece-excluded gross). Otherwise a deduction paid
    # out of excluded piece money shows as negative entitlement here but zero in the shadow, and the
    # gap drives spurious arrears on every recompute.
    return earnings - min(deductions, earnings)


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


def detect_overpayments(employee_id: UUID, period_start: date) -> None:
    """Mirror of arrears_for's negative side: for each earlier PAID period whose entitlement now
    recomputes BELOW its settled baseline, record a pending ClawbackObligation for the overpaid
    amount. Idempotent — the open-per-source unique index makes concurrent detection race-safe."""
    cutoff = period_start - timedelta(days=366)
    sources = Payslip.objects.filter(
        employee_id=employee_id, status=PayslipStatus.PAID.value,
        period_start__lt=period_start, period_start__gte=cutoff,
    ).select_related("pay_group")
    for src in sources:
        shadow = shadow_entitlement(employee_id, src.pay_group, src.period_start, src.period_end)
        baseline = src.settled_entitlement if src.settled_entitlement is not None else entitlement_of(src)
        overpaid = baseline - shadow
        if overpaid <= Decimal(0):
            continue
        amount = money(overpaid, src.pay_group.rounding)
        try:
            with transaction.atomic():
                ClawbackObligation.objects.create(
                    employee_id=employee_id, source_payslip_id=src.id, amount=amount, balance=amount,
                    currency=src.currency, number=numbering.next_number("payroll_clawback"),
                )
        except IntegrityError:
            pass  # an open obligation already covers this source (idempotent / concurrent-safe)


def statutory_context(employee_id: UUID, pay_group: PayGroup, period_end: date, salary) -> dict:
    """The tax/statutory inputs for build_result's statutory step. Local import of queries avoids the
    engine↔queries import cycle."""
    from easybiz.modules.payroll import queries
    from easybiz.modules.payroll.enums import PayFrequency, SalaryBasis

    rule_set = queries.active_tax_rule_set(period_end)
    ytd = queries.ytd_taxable(employee_id, pay_group.id, rule_set, period_end) if rule_set is not None \
        else (Decimal(0), 0, Decimal(0))
    return {
        "rule_set": rule_set,
        "monthly": pay_group.frequency == PayFrequency.MONTHLY.value,
        "ytd": ytd,
        "schemes": queries.active_schemes(period_end),
        "basic_fallback": salary.amount if salary.basis == SalaryBasis.BASIC.value else None,
    }


def compute_payslip(employee_id: UUID, pay_group: PayGroup, period_start: date, period_end: date) -> Payslip:
    """Resolve effective config for the period, evaluate + prorate via build_result, add any
    back-dated arrears, and persist an immutable, self-explaining payslip (replacing the key)."""
    computed, order, factor, as_of, salary = prepare_calc(employee_id, pay_group, period_start, period_end)
    active_loans = list(
        EmployeeLoan.objects.filter(employee_id=employee_id, status=LoanStatus.ACTIVE.value).order_by("created_at", "number")
    )
    carry_lines = carry_forward_recovery(employee_id, as_of)
    detect_overpayments(employee_id, period_start)
    active_clawbacks = list(
        ClawbackObligation.objects.filter(employee_id=employee_id, status=ClawbackStatus.ACTIVE.value).order_by("created_at", "number")
    )
    statutory = statutory_context(employee_id, pay_group, period_end, salary)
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
        # Arrears for earlier paid periods whose entitlement rose (back-dated change) are an earning
        # assembled before the statutory step, so they fall into this period's taxable base.
        extra_earnings = []
        arrears_records, arrears_total = arrears_for(employee_id, period_start, as_of)
        if arrears_total > Decimal(0):
            marker = effective(PayComponent.objects.filter(code="arrears"), as_of)
            if marker is None:
                raise PayrollError("arrears component not seeded")
            extra_earnings.append({
                "code": "arrears", "version_id": marker.id, "kind": ComponentKind.EARNING.value,
                "method": marker.method, "amount": money(arrears_total, pay_group.rounding), "prorated": False,
                "inputs": {}, "formula": "", "formula_result": None,
                "resolved_config": {"arrears": arrears_records}, "shown": True, "deferrable": False, "taxable": True,
            })
        # Piecework (optional): when the module is enabled, add Σ(qty × operation rate) for the period
        # as a taxable earning — like arrears, assembled before the statutory step so it's taxed. No
        # provider / no production → nothing added, payroll unchanged.
        piecework = capabilities.get(PieceworkProvider, optional=True)
        if piecework is not None:
            piece_total = piecework.piece_pay(employee_id, period_start, period_end)
            if piece_total > Decimal(0):
                pw_marker = effective(PayComponent.objects.filter(code="piecework"), as_of)
                if pw_marker is None:
                    raise PayrollError("piecework component not seeded")
                extra_earnings.append({
                    "code": "piecework", "version_id": pw_marker.id, "kind": ComponentKind.EARNING.value,
                    "method": pw_marker.method, "amount": money(piece_total, pay_group.rounding), "prorated": False,
                    "inputs": {}, "formula": "", "formula_result": None,
                    "resolved_config": {}, "shown": True, "deferrable": False, "taxable": True,
                })
        lines, gross, deductions, net = build_result(
            computed, order, factor, pay_group, active_loans, as_of,
            carry_lines=carry_lines, clawbacks=active_clawbacks, extra_earnings=extra_earnings, statutory=statutory)
        for line in lines:
            PayslipLine.objects.create(
                payslip=payslip, sequence=line["seq"], component_code=line["code"],
                component_version_id=line["version_id"], kind=line["kind"], method=line["method"],
                amount=line["amount"], prorated=line["prorated"], inputs=line["inputs"],
                formula=line["formula"], formula_result=line["formula_result"],
                resolved_config=line["resolved_config"], shown_on_payslip=line["shown"],
                deferrable=line.get("deferrable", False), taxable=line.get("taxable", False),
            )
        payslip.gross = gross
        payslip.total_deductions = deductions
        payslip.net = net
        payslip.save(update_fields=["gross", "total_deductions", "net"])
        return payslip
