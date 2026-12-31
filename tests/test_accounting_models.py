from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.modules.accounting.enums import AccountType, ControlType, EntryStatus, PeriodStatus
from easybiz.modules.accounting.models import (
    Account,
    Company,
    JournalEntry,
    JournalLine,
    Period,
)


def test_chart_entry_and_lines(synced, provision):
    tenant = provision(slug="acc1", modules=("accounting",))
    with tenant_context(tenant):
        co = Company.objects.create(code="C1", name="Main Co", base_currency="PKR")
        cash = Account.objects.create(company=co, code="1000", name="Cash", type=AccountType.ASSET.value,
                                      control_type=ControlType.CASH.value)
        exp = Account.objects.create(company=co, code="6000", name="Salaries", type=AccountType.EXPENSE.value)
        p = Period.objects.create(company=co, fiscal_year=2026, start=date(2026, 11, 1), end=date(2026, 11, 30))
        assert p.status == PeriodStatus.OPEN
        e = JournalEntry.objects.create(company=co, date=date(2026, 11, 30), period=p, memo="payday")
        assert e.status == EntryStatus.DRAFT
        JournalLine.objects.create(entry=e, account=exp, debit=Decimal("1000"), base_debit=Decimal("1000"),
                                   credit=0, base_credit=0, sequence=0)
        JournalLine.objects.create(entry=e, account=cash, credit=Decimal("1000"), base_credit=Decimal("1000"),
                                   debit=0, base_debit=0, sequence=1)
        assert e.lines.count() == 2
        assert sum(l.base_debit for l in e.lines.all()) == sum(l.base_credit for l in e.lines.all())
        assert cash.type == AccountType.ASSET and cash.control_type == ControlType.CASH
