import uuid
from datetime import date
from decimal import Decimal

import pytest
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.modules.accounting import commands
from easybiz.modules.accounting.enums import EntryStatus, PeriodStatus
from easybiz.modules.accounting.errors import AccountingError
from easybiz.modules.accounting.models import Account, Balance, JournalEntry

ALICE, BOB, CAROL = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
ON = date(2026, 11, 15)


def _setup(slug):
    co = commands.create_company("MAIN", "Main Co", actor_id=ALICE)
    commands.create_period(co.id, 2026, date(2026, 1, 1), date(2026, 12, 31), actor_id=ALICE)
    return co


def _balanced_lines():
    return [
        {"account_code": "5000", "debit": "1000"},
        {"account_code": "3000", "credit": "1000"},
    ]


def test_create_company_applies_starter_chart_and_deactivate(synced, provision):
    tenant = provision(slug="acx1", modules=("accounting",))
    with tenant_context(tenant):
        co = _setup("acx1")
        assert Account.objects.filter(company=co).count() >= 10
        salary = Account.objects.get(company=co, code="5000")
        commands.deactivate_account(salary.id, actor_id=ALICE)
        salary.refresh_from_db()
        assert salary.is_active is False
        with pytest.raises(AccountingError):  # code is immutable
            commands.update_account(salary.id, {"code": "9999"}, actor_id=ALICE)


def test_manual_journal_balanced_only_and_sod(synced, provision):
    tenant = provision(slug="acx2", modules=("accounting",))
    with tenant_context(tenant):
        co = _setup("acx2")
        # unbalanced draft cannot be submitted
        bad = commands.create_journal(co.id, ON, [{"account_code": "5000", "debit": "1000"}], actor_id=ALICE)
        with pytest.raises(AccountingError):
            commands.submit_journal(bad.id, actor_id=ALICE)
        # a control account cannot be touched by a manual journal
        with pytest.raises(AccountingError):
            commands.create_journal(co.id, ON, [{"account_code": "1200", "debit": "5"},
                                                {"account_code": "3000", "credit": "5"}], actor_id=ALICE)
        entry = commands.create_journal(co.id, ON, _balanced_lines(), memo="capital", actor_id=ALICE)
        commands.submit_journal(entry.id, actor_id=ALICE)
        with pytest.raises(AccountingError):  # SoD: creator cannot approve
            commands.approve_journal(entry.id, actor_id=ALICE)
        commands.approve_journal(entry.id, actor_id=BOB)
        with pytest.raises(AccountingError):  # SoD: creator/approver cannot post
            commands.post_journal(entry.id, actor_id=BOB)
        commands.post_journal(entry.id, actor_id=CAROL)
        entry.refresh_from_db()
        assert entry.status == EntryStatus.POSTED and entry.number
        assert Balance.objects.get(account__code="5000").debit == Decimal("1000")


def test_closed_period_blocks_posting(synced, provision):
    tenant = provision(slug="acx3", modules=("accounting",))
    with tenant_context(tenant):
        co = _setup("acx3")
        period = co.periods.get()
        commands.set_period_status(period.id, PeriodStatus.HARD_CLOSED.value, actor_id=ALICE)
        entry = commands.create_journal(co.id, ON, _balanced_lines(), actor_id=ALICE)
        commands.submit_journal(entry.id, actor_id=ALICE)
        commands.approve_journal(entry.id, actor_id=BOB)
        with pytest.raises(AccountingError):
            commands.post_journal(entry.id, actor_id=CAROL)


def test_reversal_creates_a_mirror_entry(synced, provision):
    tenant = provision(slug="acx4", modules=("accounting",))
    with tenant_context(tenant):
        co = _setup("acx4")
        entry = commands.create_journal(co.id, ON, _balanced_lines(), actor_id=ALICE)
        commands.submit_journal(entry.id, actor_id=ALICE)
        commands.approve_journal(entry.id, actor_id=BOB)
        commands.post_journal(entry.id, actor_id=CAROL)
        mirror = commands.reverse_journal(entry.id, actor_id=CAROL)
        entry.refresh_from_db()
        assert entry.status == EntryStatus.REVERSED and mirror.reversal_of_id == entry.id
        assert mirror.lines.get(account__code="5000").credit == Decimal("1000")  # debit became credit
        # 5000 debit 1000 then credit 1000 -> net zero across the period balance
        bal = Balance.objects.get(account__code="5000")
        assert bal.debit == Decimal("1000") and bal.credit == Decimal("1000")


def test_create_account_rejects_bad_enum_values(synced, provision):
    tenant = provision(slug="acx6", modules=("accounting",))
    with tenant_context(tenant):
        co = commands.create_company("MAIN", "Main Co", actor_id=ALICE)
        with pytest.raises(AccountingError):
            commands.create_account(co.id, "9000", "Bad", "liabilty", actor_id=ALICE)  # typo'd type
        with pytest.raises(AccountingError):
            commands.create_account(co.id, "9001", "Bad", "asset", control_type="wallet", actor_id=ALICE)


def test_sod_transitions_require_an_identified_actor(synced, provision):
    tenant = provision(slug="acx7", modules=("accounting",))
    with tenant_context(tenant):
        co = _setup("acx7")
        entry = commands.create_journal(co.id, ON, _balanced_lines(), actor_id=ALICE)
        commands.submit_journal(entry.id, actor_id=ALICE)
        with pytest.raises(AccountingError):  # a NULL actor can't satisfy SoD
            commands.approve_journal(entry.id, actor_id=None)
        commands.approve_journal(entry.id, actor_id=BOB)
        with pytest.raises(AccountingError):
            commands.post_journal(entry.id, actor_id=None)


def test_read_route_forbidden_without_permission(synced, provision):
    slug = "acx8"
    tenant = provision(slug=slug, modules=("accounting",))
    from easybiz.core.api.security import encode_tenant_token
    from easybiz.core.users import service as users
    with tenant_context(tenant):
        u = users.create_user(f"noperm@{slug}.test", tenant, password="change-me-now")  # no roles
        token = encode_tenant_token(u.id, tenant.schema_name)
    r = Client().get("/api/accounting/companies",
                     HTTP_HOST=f"{slug}.localhost", HTTP_AUTHORIZATION=f"Bearer {token}")
    assert r.status_code == 403


def test_http_company_create_and_list(synced, provision):
    slug = "acx5"
    provision(slug=slug, modules=("accounting",))
    token = Client().post(
        "/api/auth/login",
        data={"email": f"owner@{slug}.test", "password": "change-me-now"},
        content_type="application/json", HTTP_HOST=f"{slug}.localhost",
    ).json()["access_token"]
    hdr = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    r = Client().post("/api/accounting/companies", data={"code": "MAIN", "name": "Main"},
                      content_type="application/json", **hdr)
    assert r.status_code == 201, r.content
    accounts = Client().get(f"/api/accounting/companies/{r.json()['id']}/accounts", **hdr).json()
    assert any(a["code"] == "5000" for a in accounts)  # starter chart applied
