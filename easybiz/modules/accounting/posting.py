from __future__ import annotations

import json
import logging
from collections import defaultdict
from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db import IntegrityError, models, transaction
from django.utils import timezone

from easybiz.core.events import service as events
from easybiz.core.numbering import service as numbering
from easybiz.modules.accounting.enums import ControlType, EntryStatus, ExceptionStatus, PeriodStatus
from easybiz.modules.accounting.errors import AccountingError
from easybiz.modules.accounting.models import (
    Account,
    Balance,
    Company,
    ExceptionQueue,
    JournalEntry,
    JournalLine,
    Period,
    PostingRule,
)

_DATE_KEYS = ("date", "pay_date")

logger = logging.getLogger(__name__)


def post(event: str, payload: dict, *, actor_id: UUID | None) -> str | None:
    """Post the journal a PostingRule maps `event`/`payload` to. Returns the entry number, or parks
    the whole attempt in the exception queue and returns None if any business check fails (no partial
    write). Replay-once: a payload idempotency_key that already posted returns that entry's number.
    """
    key = payload.get("idempotency_key")
    try:
        return _post_core(event, payload, actor_id=actor_id)
    except AccountingError as exc:
        return _park(event, payload, str(exc), key)
    except IntegrityError:
        # Lost an idempotency-key race (another delivery inserted first): the ledger already holds the
        # entry, so collapse to its number rather than surfacing a 500. Replay-once still holds.
        existing = JournalEntry.objects.filter(idempotency_key=key).first() if key else None
        if existing is not None:
            return existing.number
        raise


def _park(event: str, payload: dict, reason: str, key: str | None) -> None:
    """Record a failed posting attempt and announce it, so a parked journal is never silent."""
    # Every check raises before the insert txn opens, so nothing to roll back — the queue row sticks.
    ExceptionQueue.objects.create(event=event, payload=payload, reason=reason, idempotency_key=key or "")
    logger.warning("accounting posting parked for %s: %s", event, reason)
    events.publish(
        "accounting.posting.failed",
        {"event": event, "reason": reason, "idempotency_key": key or ""},
        producer="accounting",
    )
    return None


def replay(exception_id: UUID, *, actor_id: UUID | None) -> str | None:
    """Re-run a parked attempt after the rule/chart is fixed; mark it replayed on success."""
    row = ExceptionQueue.objects.filter(id=exception_id, status=ExceptionStatus.OPEN.value).first()
    if row is None:
        raise AccountingError("exception not found or already resolved", 404)
    try:
        number = _post_core(row.event, row.payload, actor_id=actor_id)
    except AccountingError as exc:
        row.reason = str(exc)
        row.save(update_fields=["reason"])
        return None
    row.status = ExceptionStatus.REPLAYED.value
    row.resolved_at = timezone.now()
    row.save(update_fields=["status", "resolved_at"])
    return number


def _post_core(event: str, payload: dict, *, actor_id: UUID | None) -> str | None:
    key = payload.get("idempotency_key")
    if key:
        existing = JournalEntry.objects.filter(idempotency_key=key).first()
        if existing is not None:
            return existing.number
    on = _payload_date(payload)
    company = _resolve_company(payload)
    period = _open_period(company, on)
    rule = _resolve_rule(event, company, on)
    lines = _build_lines(rule, payload, company)
    currency = payload.get("currency") or company.base_currency
    with transaction.atomic():
        number = numbering.next_number("journal", key=key)
        entry = JournalEntry.objects.create(
            company=company, number=number, date=on, period=period, status=EntryStatus.POSTED.value,
            source_ref=payload.get("source_ref", ""), idempotency_key=key,
            memo=rule.conditions.get("memo", event), created_by=actor_id, posted_by=actor_id,
            posted_at=timezone.now(),
        )
        for ln in lines:
            JournalLine.objects.create(
                entry=entry, account=ln["account"], party_id=ln["party_id"], debit=ln["debit"],
                credit=ln["credit"], currency=currency, rate=Decimal(1), base_debit=ln["debit"],
                base_credit=ln["credit"], dimensions=ln["dimensions"], memo=ln["memo"], sequence=ln["seq"],
            )
        _update_balances(entry, period, lines)
    return number


def _payload_date(payload: dict) -> date:
    for k in _DATE_KEYS:
        v = payload.get(k)
        if v:
            return date.fromisoformat(v) if isinstance(v, str) else v
    raise AccountingError("payload has no posting date", 422)


def _resolve_company(payload: dict) -> Company:
    cid = payload.get("company_id")
    if cid:
        co = Company.objects.filter(id=cid).first()
        if co is None:
            raise AccountingError(f"company {cid} not found", 404)
        return co
    # Single-company tenants (the launch assumption) resolve implicitly. A multi-company tenant must
    # carry company_id in the payload; until producers emit it (Phase 2) the attempt parks visibly.
    active = list(Company.objects.filter(is_active=True)[:2])
    if len(active) != 1:
        raise AccountingError("no company_id in payload and no single default company", 422)
    return active[0]


def _open_period(company: Company, on: date) -> Period:
    period = Period.objects.filter(company=company, start__lte=on, end__gte=on).first()
    if period is None:
        raise AccountingError(f"no fiscal period covers {on.isoformat()}", 422)
    if period.status != PeriodStatus.OPEN:
        raise AccountingError(f"period {period.fiscal_year} is {period.status} — posting blocked", 422)
    return period


def _resolve_rule(event: str, company: Company, on: date) -> PostingRule:
    rules = list(
        PostingRule.objects.filter(event=event, is_active=True, effective_from__lte=on)
        .filter(models.Q(effective_to__isnull=True) | models.Q(effective_to__gte=on))
        .filter(models.Q(company__isnull=True) | models.Q(company=company))
        .order_by("-effective_from")
    )
    rule = next((r for r in rules if r.company_id == company.id), None) or next(
        (r for r in rules if r.company_id is None), None
    )
    if rule is None:
        raise AccountingError(f"no active posting rule for event {event!r}", 422)
    return rule


def _lookup(key: str, scope: dict, payload: dict):
    return scope[key] if key in scope else payload.get(key)


def _build_lines(rule: PostingRule, payload: dict, company: Company) -> list[dict]:
    try:
        return _build_lines_inner(rule, payload, company)
    except AccountingError:
        raise
    except (KeyError, TypeError, ValueError, ArithmeticError) as exc:
        # A malformed rule template (missing side/amount/account, non-numeric amount) parks the whole
        # attempt like any other check failure, instead of escaping as a raw 500.
        raise AccountingError(f"malformed posting rule for {rule.event!r}: {exc}", 422) from exc


def _build_lines_inner(rule: PostingRule, payload: dict, company: Company) -> list[dict]:
    built: list[dict] = []
    seq = 0
    for tpl in rule.line_templates:
        items = _lookup(tpl["foreach"], {}, payload) if tpl.get("foreach") else [payload]
        for item in items or []:
            scope = item if isinstance(item, dict) else {}
            amount = Decimal(str(_lookup(tpl["amount"], scope, payload) or "0"))
            if amount == 0:
                continue
            account = _account(company, tpl["account"])
            # A subledger control account is posted to only by that subledger; an event rule must opt
            # in explicitly (allow_control) so a careless mapping can't corrupt control-vs-subledger.
            if account.control_type != ControlType.NONE and not tpl.get("allow_control"):
                raise AccountingError(
                    f"account {account.code} is a {account.control_type} control account — "
                    f"the rule must set allow_control to post it", 422)
            dimensions = {
                name: str(_lookup(src, scope, payload))
                for name, src in tpl.get("dimensions", {}).items()
                if _lookup(src, scope, payload) not in (None, "")
            }
            _check_required_dims(account, dimensions)
            party = _lookup(tpl["party"], scope, payload) if tpl.get("party") else None
            is_debit = tpl["side"] == "debit"
            built.append({
                "account": account,
                "debit": amount if is_debit else Decimal(0),
                "credit": amount if not is_debit else Decimal(0),
                "dimensions": dimensions,
                "party_id": party,
                "memo": tpl.get("memo", ""),
                "seq": seq,
            })
            seq += 1
    if not built:
        raise AccountingError("posting rule produced no lines", 422)
    debit = sum((ln["debit"] for ln in built), Decimal(0))
    credit = sum((ln["credit"] for ln in built), Decimal(0))
    if debit != credit:
        raise AccountingError(f"posting rule unbalanced: debit {debit} != credit {credit}", 422)
    return built


def _account(company: Company, code: str) -> Account:
    account = Account.objects.filter(company=company, code=code, is_active=True).first()
    if account is None:
        raise AccountingError(f"account {code!r} not found in the chart", 422)
    return account


def _check_required_dims(account: Account, dimensions: dict) -> None:
    missing = [d for d in account.required_dimensions if d not in dimensions]
    if missing:
        raise AccountingError(f"account {account.code} requires dimension(s) {missing}", 422)


def _dim_key(dimensions: dict) -> str:
    return json.dumps(dimensions, sort_keys=True) if dimensions else ""


def rollup_balances(entry: JournalEntry) -> None:
    """Add a posted entry's lines into the per-account/period/dimension running Balance rows."""
    _apply_balances(
        entry.period,
        [{"account": ln.account, "debit": ln.base_debit, "credit": ln.base_credit, "dimensions": ln.dimensions}
         for ln in entry.lines.all()],
    )


def _update_balances(entry: JournalEntry, period: Period, lines: list[dict]) -> None:
    _apply_balances(period, lines)


def _apply_balances(period: Period, lines: list[dict]) -> None:
    agg: dict[tuple, list[Decimal]] = defaultdict(lambda: [Decimal(0), Decimal(0)])
    for ln in lines:
        bucket = agg[(ln["account"].id, _dim_key(ln["dimensions"]))]
        bucket[0] += ln["debit"]
        bucket[1] += ln["credit"]
    for (account_id, dim_key), (debit, credit) in agg.items():
        bal, _ = Balance.objects.select_for_update().get_or_create(
            account_id=account_id, period=period, dimension_key=dim_key,
            defaults={"debit": Decimal(0), "credit": Decimal(0)},
        )
        bal.debit += debit
        bal.credit += credit
        bal.save(update_fields=["debit", "credit"])
