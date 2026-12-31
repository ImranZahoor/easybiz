from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.events import service as events
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.modules.accounting import commands as acc
from easybiz.modules.accounting.enums import EntryStatus
from easybiz.modules.accounting.models import JournalEntry, JournalLine
from easybiz.modules.payroll import commands as payroll
from easybiz.modules.payroll.models import PayComponent, StructureComponent
from tests.test_payroll_run_lifecycle import FROM, _approver, _group, _member, _pending, _run, _structure


def _company_with_period():
    co = acc.create_company("MAIN", "Main Co", actor_id=None)
    acc.create_period(co.id, 2026, date(2026, 1, 1), date(2026, 12, 31), actor_id=None)
    return co


def _paid_run(tenant):
    group, s = _group(), _structure()
    PayComponent.objects.create(code="union_due", name="Union", kind="deduction", method="fixed",
                                config={"amount": "5000"}, effective_from=FROM)
    PayComponent.objects.create(code="grp_ins", name="Grp ins", kind="employer_contribution", method="fixed",
                                config={"amount": "6000"}, effective_from=FROM)
    StructureComponent.objects.create(structure=s, component_code="union_due", order=1)
    StructureComponent.objects.create(structure=s, component_code="grp_ins", order=2)
    _member(group, s, "E")
    sub = users.create_user("sub@app.test", tenant, password="change-me-now")
    ap = _approver(tenant, "app@app.test")
    run = _run(group, sub.id)
    payroll.compute_run(run, sub.id)
    payroll.submit_run(run, sub.id)
    _req, task = _pending(run)
    workflow.act(task.id, ap.id, "approve")
    run.refresh_from_db()
    payroll.mark_paid(run, sub.id)
    return run, sub


def test_payroll_run_posts_balanced_salary_journal_idempotently(synced, provision):
    tenant = provision(slug="app1", modules=("hr", "payroll", "accounting"))
    with tenant_context(tenant):
        _company_with_period()
        run, _sub = _paid_run(tenant)
        events.dispatch_pending()  # deliver payroll.run.completed -> accounting handler
        entry = JournalEntry.objects.get(idempotency_key=f"payroll:run:{run.id}")
        assert entry.status == EntryStatus.POSTED
        debit = sum(l.base_debit for l in entry.lines.all())
        credit = sum(l.base_credit for l in entry.lines.all())
        assert debit == credit and debit > 0
        # salary expense = gross (50000), net salary payable = net (45000)
        assert entry.lines.get(account__code="5000").base_debit == Decimal("50000")
        assert entry.lines.get(account__code="2000").base_credit == Decimal("45000")
        # redelivery is a no-op
        events.dispatch_pending()
        assert JournalEntry.objects.filter(idempotency_key=f"payroll:run:{run.id}").count() == 1


def test_reversed_run_reverses_the_journal(synced, provision):
    tenant = provision(slug="app2", modules=("hr", "payroll", "accounting"))
    with tenant_context(tenant):
        _company_with_period()
        run, sub = _paid_run(tenant)
        events.dispatch_pending()
        original = JournalEntry.objects.get(idempotency_key=f"payroll:run:{run.id}")
        payroll.reverse_run(run, sub.id)
        events.dispatch_pending()  # deliver payroll.run.reversed
        original.refresh_from_db()
        assert original.status == EntryStatus.REVERSED
        mirror = JournalEntry.objects.get(reversal_of=original)
        assert mirror.lines.get(account__code="5000").base_credit == Decimal("50000")  # expense reversed
