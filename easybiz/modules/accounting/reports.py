from __future__ import annotations

from decimal import Decimal

from easybiz.core.reporting.datasets import Column, Dataset, register_dataset
from easybiz.modules.accounting.enums import AccountType, EntryStatus
from easybiz.modules.accounting.models import Balance, JournalLine

PERM = "accounting.read"


def _account_totals(params: dict, types: tuple[str, ...] | None) -> list[dict]:
    """Per-account summed debit/credit from the Balance rollup, optionally restricted to account
    types (P&L = income/expense, balance sheet = asset/liability/equity)."""
    filters = params.get("filters") or {}
    qs = Balance.objects.select_related("account", "account__company", "period")
    if filters.get("company"):
        qs = qs.filter(account__company__code=filters["company"])
    if filters.get("fiscal_year"):
        qs = qs.filter(period__fiscal_year=int(filters["fiscal_year"]))
    if types:
        qs = qs.filter(account__type__in=types)
    agg: dict = {}
    for bal in qs:
        acc = bal.account
        row = agg.setdefault(acc.id, {"account_code": acc.code, "account_name": acc.name,
                                      "type": acc.type, "_d": Decimal(0), "_c": Decimal(0)})
        row["_d"] += bal.debit
        row["_c"] += bal.credit
    out = []
    for row in agg.values():
        debit, credit = row.pop("_d"), row.pop("_c")
        out.append({**row, "debit": str(debit), "credit": str(credit), "balance": str(debit - credit)})
    return sorted(out, key=lambda r: r["account_code"])[: params.get("limit") or None]


def _general_ledger(params: dict) -> list[dict]:
    """Posted journal lines, newest first; filter by account code and entry-date range."""
    filters = params.get("filters") or {}
    qs = JournalLine.objects.select_related("entry", "account").filter(entry__status=EntryStatus.POSTED.value)
    if filters.get("account"):
        qs = qs.filter(account__code=filters["account"])
    if params.get("date_from"):
        qs = qs.filter(entry__date__gte=params["date_from"])
    if params.get("date_to"):
        qs = qs.filter(entry__date__lte=params["date_to"])
    qs = qs.order_by("-entry__date", "entry__number", "sequence")
    return [
        {
            "date": ln.entry.date.isoformat(),
            "number": ln.entry.number,
            "account_code": ln.account.code,
            "account_name": ln.account.name,
            "debit": str(ln.base_debit),
            "credit": str(ln.base_credit),
            "memo": ln.memo,
        }
        for ln in qs[: params.get("limit") or None]
    ]


_SUMMARY_COLUMNS = [
    Column("account_code", "string", "Account"),
    Column("account_name", "string", "Name"),
    Column("type", "string", "Type"),
    Column("debit", "number", "Debit"),
    Column("credit", "number", "Credit"),
    Column("balance", "number", "Balance"),
]


def register() -> None:
    register_dataset(Dataset(
        key="accounting.trial_balance", label="Trial balance", permission=PERM,
        columns=_SUMMARY_COLUMNS, filterable=["company", "fiscal_year"],
        rows=lambda p: _account_totals(p, None)))
    register_dataset(Dataset(
        key="accounting.profit_and_loss", label="Profit & loss", permission=PERM,
        columns=_SUMMARY_COLUMNS, filterable=["company", "fiscal_year"],
        rows=lambda p: _account_totals(p, (AccountType.INCOME.value, AccountType.EXPENSE.value))))
    register_dataset(Dataset(
        key="accounting.balance_sheet", label="Balance sheet", permission=PERM,
        columns=_SUMMARY_COLUMNS, filterable=["company", "fiscal_year"],
        rows=lambda p: _account_totals(
            p, (AccountType.ASSET.value, AccountType.LIABILITY.value, AccountType.EQUITY.value))))
    register_dataset(Dataset(
        key="accounting.general_ledger", label="General ledger", permission=PERM,
        columns=[
            Column("date", "date", "Date"),
            Column("number", "string", "Journal"),
            Column("account_code", "string", "Account"),
            Column("account_name", "string", "Name"),
            Column("debit", "number", "Debit"),
            Column("credit", "number", "Credit"),
            Column("memo", "string", "Memo"),
        ],
        filterable=["account"], date_column="entry_date", rows=_general_ledger))
