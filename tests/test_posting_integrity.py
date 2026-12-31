from datetime import date
from decimal import Decimal

import pytest
from django.db import Error, transaction
from django_tenants.utils import tenant_context

from easybiz.modules.accounting.enums import AccountType, EntryStatus
from easybiz.modules.accounting.models import Account, Company, JournalEntry, JournalLine, Period


def _chart(slug):
    co = Company.objects.create(code="C1", name="Co", base_currency="PKR")
    exp = Account.objects.create(company=co, code="6000", name="Exp", type=AccountType.EXPENSE.value)
    cash = Account.objects.create(company=co, code="1000", name="Cash", type=AccountType.ASSET.value)
    p = Period.objects.create(company=co, fiscal_year=2026, start=date(2026, 11, 1), end=date(2026, 11, 30))
    return co, exp, cash, p


def _entry(co, p, status):
    return JournalEntry.objects.create(company=co, date=date(2026, 11, 30), period=p, status=status)


def _line(entry, account, debit, credit, seq):
    return JournalLine.objects.create(
        entry=entry, account=account, debit=debit, credit=credit,
        base_debit=debit, base_credit=credit, sequence=seq)


@pytest.mark.parametrize("slug", ["pi1", "pi2"])  # the trigger must exist in every tenant schema
def test_posting_integrity(synced, provision, slug):
    tenant = provision(slug=slug, modules=("accounting",))
    with tenant_context(tenant):
        co, exp, cash, p = _chart(slug)

        # A balanced posted entry commits fine.
        with transaction.atomic():
            e = _entry(co, p, EntryStatus.POSTED.value)
            _line(e, exp, Decimal("1000"), Decimal("0"), 0)
            _line(e, cash, Decimal("0"), Decimal("1000"), 1)
        assert e.lines.count() == 2

        # An unbalanced posted entry is rejected at commit (deferred), with no partial write.
        with pytest.raises(Error):
            with transaction.atomic():
                bad = _entry(co, p, EntryStatus.POSTED.value)
                _line(bad, exp, Decimal("1000"), Decimal("0"), 0)
                _line(bad, cash, Decimal("0"), Decimal("600"), 1)
        assert not JournalEntry.objects.filter(id=bad.id).exists()

        # A balanced draft is fine even while unbalanced (drafts aren't enforced).
        with transaction.atomic():
            d = _entry(co, p, EntryStatus.DRAFT.value)
            _line(d, exp, Decimal("50"), Decimal("0"), 0)
        assert d.lines.count() == 1

        # Posted lines are immutable: update and delete both fail immediately.
        posted_line = e.lines.first()
        with pytest.raises(Error):
            posted_line.debit = Decimal("999")
            posted_line.save(update_fields=["debit"])
        with pytest.raises(Error):
            e.lines.first().delete()
        assert e.lines.count() == 2
