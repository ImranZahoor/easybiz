from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import UUID

from django.db import transaction
from django.utils import timezone

from easybiz.core.audit import service as audit
from easybiz.core.numbering import service as numbering
from easybiz.modules.accounting import posting
from easybiz.modules.accounting.enums import AccountType, ControlType, EntryStatus, PeriodStatus
from easybiz.modules.accounting.errors import AccountingError
from easybiz.modules.accounting.models import Account, Company, JournalEntry, JournalLine, Period
from easybiz.modules.accounting.posting import post, replay  # noqa: F401 (re-export the engine)


# --- Companies ---

def create_company(code: str, name: str, *, base_currency: str = "PKR", actor_id: UUID,
                   with_starter_chart: bool = True) -> Company:
    """Create a posting entity and (by default) populate the starter chart so it is usable at once."""
    if Company.objects.filter(code=code).exists():
        raise AccountingError(f"company {code!r} already exists", 409)
    company = Company.objects.create(code=code, name=name, base_currency=base_currency)
    if with_starter_chart:
        from easybiz.modules.accounting.seed import STARTER_CHART

        Account.objects.bulk_create([
            Account(company=company, code=c, name=n, type=t, control_type=ct)
            for c, n, t, ct in STARTER_CHART
        ])
    audit.record(actor_id, "accounting.company.created", entity="company", entity_id=str(company.id))
    return company


# --- Chart of accounts ---

def create_account(company_id: UUID, code: str, name: str, type: str, *, control_type: str = "none",
                   parent_id: UUID | None = None, currency: str = "", required_dimensions=None,
                   actor_id: UUID) -> Account:
    if type not in {t.value for t in AccountType}:
        raise AccountingError(f"unknown account type {type!r}", 422)
    if control_type not in {c.value for c in ControlType}:
        raise AccountingError(f"unknown control type {control_type!r}", 422)
    if Account.objects.filter(company_id=company_id, code=code).exists():
        raise AccountingError(f"account {code!r} already exists", 409)
    account = Account.objects.create(
        company_id=company_id, code=code, name=name, type=type, control_type=control_type,
        parent_id=parent_id, currency=currency, required_dimensions=required_dimensions or [])
    audit.record(actor_id, "accounting.account.created", entity="account", entity_id=str(account.id))
    return account


def update_account(account_id: UUID, changes: dict, *, actor_id: UUID) -> Account:
    """Edit an account; `code` is immutable (referenced by posting rules and documents)."""
    account = _get_account(account_id)
    if "code" in changes and changes["code"] != account.code:
        raise AccountingError("account code cannot be changed", 422)
    for field in ("name", "control_type", "currency", "required_dimensions", "parent_id", "is_active"):
        if field in changes:
            setattr(account, field, changes[field])
    account.save()
    audit.record(actor_id, "accounting.account.updated", entity="account", entity_id=str(account.id))
    return account


def deactivate_account(account_id: UUID, *, actor_id: UUID) -> Account:
    """Retire an account (never deleted — its postings stay in the ledger)."""
    return update_account(account_id, {"is_active": False}, actor_id=actor_id)


# --- Periods ---

def create_period(company_id: UUID, fiscal_year: int, start: date, end: date, *, actor_id: UUID) -> Period:
    if Period.objects.filter(company_id=company_id, start=start).exists():
        raise AccountingError("a period already starts on that date", 409)
    period = Period.objects.create(company_id=company_id, fiscal_year=fiscal_year, start=start, end=end)
    audit.record(actor_id, "accounting.period.created", entity="period", entity_id=str(period.id))
    return period


def set_period_status(period_id: UUID, status: str, *, actor_id: UUID) -> Period:
    if status not in {s.value for s in PeriodStatus}:
        raise AccountingError(f"unknown period status {status!r}", 422)
    period = Period.objects.filter(id=period_id).first()
    if period is None:
        raise AccountingError("period not found", 404)
    period.status = status
    period.save(update_fields=["status"])
    audit.record(actor_id, "accounting.period.status", entity="period", entity_id=str(period.id),
                 after={"status": status})
    return period


# --- Manual journals (draft -> submit -> approve -> post -> reverse) with SoD ---

def create_journal(company_id: UUID, on: date, lines: list[dict], *, memo: str = "", actor_id: UUID) -> JournalEntry:
    """Open a draft manual journal. Manual lines may not touch a subledger control account."""
    if not lines:
        raise AccountingError("a journal needs at least one line", 422)
    period = _period_covering(company_id, on)
    company = Company.objects.get(id=company_id)
    resolved = [(_account_for(company, ln["account_code"]), ln) for ln in lines]
    for account, _ln in resolved:
        if account.control_type != ControlType.NONE:
            raise AccountingError(
                f"account {account.code} is a {account.control_type} control account — post it from its subledger", 422)
    with transaction.atomic():
        entry = JournalEntry.objects.create(
            company=company, date=on, period=period, status=EntryStatus.DRAFT.value, memo=memo,
            created_by=actor_id)
        for seq, (account, ln) in enumerate(resolved):
            debit = Decimal(str(ln.get("debit") or "0"))
            credit = Decimal(str(ln.get("credit") or "0"))
            JournalLine.objects.create(
                entry=entry, account=account, party_id=ln.get("party_id"), debit=debit, credit=credit,
                currency=company.base_currency, rate=Decimal(1), base_debit=debit, base_credit=credit,
                dimensions=ln.get("dimensions") or {}, memo=ln.get("memo", ""), sequence=seq)
    audit.record(actor_id, "accounting.journal.created", entity="journal", entity_id=str(entry.id))
    return entry


def submit_journal(entry_id: UUID, *, actor_id: UUID) -> JournalEntry:
    entry = _get_entry(entry_id)
    if entry.status != EntryStatus.DRAFT:
        raise AccountingError("only a draft journal can be submitted", 409)
    _assert_balanced(entry)
    entry.status = EntryStatus.PENDING_APPROVAL.value
    entry.save(update_fields=["status"])
    audit.record(actor_id, "accounting.journal.submitted", entity="journal", entity_id=str(entry.id))
    return entry


def approve_journal(entry_id: UUID, *, actor_id: UUID) -> JournalEntry:
    entry = _get_entry(entry_id)
    if entry.status != EntryStatus.PENDING_APPROVAL:
        raise AccountingError("only a submitted journal can be approved", 409)
    if actor_id is None:
        raise AccountingError("an identified actor is required to approve", 422)  # SoD can't rest on NULL
    if entry.created_by == actor_id:
        raise AccountingError("the creator cannot approve their own journal", 422)  # SoD
    entry.status = EntryStatus.APPROVED.value
    entry.approved_by = actor_id
    entry.save(update_fields=["status", "approved_by"])
    audit.record(actor_id, "accounting.journal.approved", entity="journal", entity_id=str(entry.id))
    return entry


def post_journal(entry_id: UUID, *, actor_id: UUID) -> JournalEntry:
    entry = _get_entry(entry_id)
    if entry.status != EntryStatus.APPROVED:
        raise AccountingError("only an approved journal can be posted", 409)
    if actor_id is None:
        raise AccountingError("an identified actor is required to post", 422)  # SoD can't rest on NULL
    if actor_id in (entry.created_by, entry.approved_by):
        raise AccountingError("the creator and approver cannot post the journal", 422)  # SoD
    if entry.period.status != PeriodStatus.OPEN:
        raise AccountingError(f"period {entry.period.fiscal_year} is {entry.period.status} — posting blocked", 422)
    _assert_balanced(entry)
    with transaction.atomic():
        entry.number = numbering.next_number("journal", key=f"journal:{entry.id}")
        entry.status = EntryStatus.POSTED.value
        entry.posted_by = actor_id
        entry.posted_at = timezone.now()
        entry.save(update_fields=["number", "status", "posted_by", "posted_at"])
        posting.rollup_balances(entry)
    audit.record(actor_id, "accounting.journal.posted", entity="journal", entity_id=str(entry.id))
    return entry


def reverse_journal(entry_id: UUID, *, actor_id: UUID) -> JournalEntry:
    """Post a mirror entry (debits/credits swapped) and mark the original reversed."""
    entry = _get_entry(entry_id)
    if entry.status != EntryStatus.POSTED:
        raise AccountingError("only a posted journal can be reversed", 409)
    if entry.period.status == PeriodStatus.HARD_CLOSED:
        raise AccountingError("cannot reverse into a hard-closed period", 422)
    with transaction.atomic():
        mirror = JournalEntry.objects.create(
            company=entry.company, number=numbering.next_number("journal", key=f"journal:rev:{entry.id}"),
            date=entry.date, period=entry.period, status=EntryStatus.POSTED.value,
            memo=f"Reversal of {entry.number}", source_ref=entry.source_ref, reversal_of=entry,
            created_by=actor_id, approved_by=actor_id, posted_by=actor_id, posted_at=timezone.now())
        for ln in entry.lines.all():
            JournalLine.objects.create(
                entry=mirror, account=ln.account, party_id=ln.party_id, debit=ln.credit, credit=ln.debit,
                currency=ln.currency, rate=ln.rate, base_debit=ln.base_credit, base_credit=ln.base_debit,
                dimensions=ln.dimensions, memo=ln.memo, sequence=ln.sequence)
        entry.status = EntryStatus.REVERSED.value
        entry.save(update_fields=["status"])
        posting.rollup_balances(mirror)
    audit.record(actor_id, "accounting.journal.reversed", entity="journal", entity_id=str(entry.id))
    return mirror


# --- helpers ---

def _get_account(account_id: UUID) -> Account:
    account = Account.objects.filter(id=account_id).first()
    if account is None:
        raise AccountingError("account not found", 404)
    return account


def _account_for(company: Company, code: str) -> Account:
    account = Account.objects.filter(company=company, code=code, is_active=True).first()
    if account is None:
        raise AccountingError(f"account {code!r} not found in the chart", 422)
    return account


def _get_entry(entry_id: UUID) -> JournalEntry:
    entry = JournalEntry.objects.filter(id=entry_id).select_related("period").first()
    if entry is None:
        raise AccountingError("journal not found", 404)
    return entry


def _period_covering(company_id: UUID, on: date) -> Period:
    period = Period.objects.filter(company_id=company_id, start__lte=on, end__gte=on).first()
    if period is None:
        raise AccountingError(f"no fiscal period covers {on.isoformat()}", 422)
    return period


def _assert_balanced(entry: JournalEntry) -> None:
    debit = sum((ln.base_debit for ln in entry.lines.all()), Decimal(0))
    credit = sum((ln.base_credit for ln in entry.lines.all()), Decimal(0))
    if debit != credit or debit == 0:
        raise AccountingError(f"journal is not balanced: debit {debit} != credit {credit}", 422)
