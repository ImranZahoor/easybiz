import uuid
from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.modules.accounting import posting
from easybiz.modules.accounting.enums import AccountType, ExceptionStatus, PeriodStatus
from easybiz.modules.accounting.models import (
    Account,
    Balance,
    Company,
    ExceptionQueue,
    JournalEntry,
    Period,
    PostingRule,
)

ACTOR = uuid.uuid4()
EVENT = "test.thing.happened"


def _chart(open_period=True):
    co = Company.objects.create(code="C1", name="Co", base_currency="PKR")
    Account.objects.create(company=co, code="6000", name="Expense", type=AccountType.EXPENSE.value)
    Account.objects.create(company=co, code="2000", name="Payable", type=AccountType.LIABILITY.value)
    status = PeriodStatus.OPEN.value if open_period else PeriodStatus.HARD_CLOSED.value
    Period.objects.create(company=co, fiscal_year=2026, start=date(2026, 11, 1), end=date(2026, 11, 30),
                          status=status)
    return co


def _rule(co, templates, event=EVENT, effective=date(2020, 1, 1)):
    return PostingRule.objects.create(company=co, event=event, effective_from=effective,
                                      line_templates=templates)


_BALANCED = [
    {"account": "6000", "side": "debit", "amount": "amount"},
    {"account": "2000", "side": "credit", "amount": "amount"},
]


def _payload(amount="1000", key=None, **extra):
    p = {"date": "2026-11-30", "amount": amount, **extra}
    if key:
        p["idempotency_key"] = key
    return p


def test_balanced_rule_posts_once_and_is_idempotent(synced, provision):
    tenant = provision(slug="pea", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart()
        _rule(co, _BALANCED)
        number = posting.post(EVENT, _payload(key="k1"), actor_id=ACTOR)
        assert number and JournalEntry.objects.filter(status="posted").count() == 1
        # replay-once: same key returns the same number, no second entry
        assert posting.post(EVENT, _payload(key="k1"), actor_id=ACTOR) == number
        assert JournalEntry.objects.filter(status="posted").count() == 1
        exp = Account.objects.get(code="6000")
        assert Balance.objects.get(account=exp).debit == Decimal("1000")


def test_closed_period_goes_to_exception_queue_no_write(synced, provision):
    tenant = provision(slug="peb", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart(open_period=False)
        _rule(co, _BALANCED)
        assert posting.post(EVENT, _payload(key="k2"), actor_id=ACTOR) is None
        assert JournalEntry.objects.count() == 0
        q = ExceptionQueue.objects.get()
        assert q.status == ExceptionStatus.OPEN and "blocked" in q.reason


def test_parked_posting_announces_failure_event(synced, provision):
    tenant = provision(slug="pef", modules=("accounting",))
    with tenant_context(tenant):
        _chart(open_period=False)  # closed period -> parks
        co = Company.objects.get()
        _rule(co, _BALANCED)
        assert posting.post(EVENT, _payload(key="kf"), actor_id=ACTOR) is None
        failed = OutboxEvent.objects.filter(name="accounting.posting.failed")
        assert failed.count() == 1 and failed.first().payload["event"] == EVENT


def test_multi_company_without_company_id_parks(synced, provision):
    tenant = provision(slug="pem", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart()
        Company.objects.create(code="C2", name="Second", base_currency="PKR")  # now ambiguous
        _rule(co, _BALANCED)
        assert posting.post(EVENT, _payload(key="km"), actor_id=ACTOR) is None
        assert "single default company" in ExceptionQueue.objects.get().reason
        assert OutboxEvent.objects.filter(name="accounting.posting.failed").count() == 1


def test_malformed_rule_template_parks_not_500(synced, provision):
    tenant = provision(slug="pemal", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart()
        _rule(co, [{"account": "6000", "side": "debit"}])  # missing "amount"
        assert posting.post(EVENT, _payload(key="kmal"), actor_id=ACTOR) is None
        assert "malformed" in ExceptionQueue.objects.get().reason


def test_unbalanced_rule_queues(synced, provision):
    tenant = provision(slug="pec", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart()
        _rule(co, [{"account": "6000", "side": "debit", "amount": "amount"}])  # one-sided
        assert posting.post(EVENT, _payload(), actor_id=ACTOR) is None
        assert JournalEntry.objects.count() == 0
        assert "unbalanced" in ExceptionQueue.objects.get().reason


def test_rule_posting_to_control_account_is_blocked(synced, provision):
    tenant = provision(slug="pee", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart()
        Account.objects.create(company=co, code="1200", name="AR", type=AccountType.ASSET.value,
                               control_type="receivable")
        _rule(co, [{"account": "6000", "side": "debit", "amount": "amount"},
                   {"account": "1200", "side": "credit", "amount": "amount"}])  # control account
        assert posting.post(EVENT, _payload(key="kc"), actor_id=ACTOR) is None
        assert JournalEntry.objects.count() == 0
        assert "control account" in ExceptionQueue.objects.get().reason


def test_missing_required_dimension_queues_then_replay_posts(synced, provision):
    tenant = provision(slug="ped", modules=("accounting",))
    with tenant_context(tenant):
        co = _chart()
        exp = Account.objects.get(code="6000")
        exp.required_dimensions = ["dept"]
        exp.save(update_fields=["required_dimensions"])
        _rule(co, _BALANCED)  # debit line carries no dept dimension
        assert posting.post(EVENT, _payload(key="k4"), actor_id=ACTOR) is None
        q = ExceptionQueue.objects.get()
        assert "dept" in q.reason
        # fix the rule to tag the dimension, then replay the same parked payload
        rule = PostingRule.objects.get(event=EVENT)
        rule.line_templates = [
            {"account": "6000", "side": "debit", "amount": "amount", "dimensions": {"dept": "dept_id"}},
            {"account": "2000", "side": "credit", "amount": "amount"},
        ]
        rule.save(update_fields=["line_templates"])
        q.payload = {**q.payload, "dept_id": str(uuid.uuid4())}
        q.save(update_fields=["payload"])
        number = posting.replay(q.id, actor_id=ACTOR)
        assert number
        q.refresh_from_db()
        assert q.status == ExceptionStatus.REPLAYED and q.resolved_at is not None
        assert JournalEntry.objects.filter(status="posted").count() == 1
