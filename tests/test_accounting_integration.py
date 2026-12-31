from decimal import Decimal

from django.core.management import call_command
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.items.models import Item
from easybiz.core.parties.models import Party
from easybiz.core.reporting import datasets as ds
from easybiz.core.users import service as users
from easybiz.modules.accounting.enums import EntryStatus
from easybiz.modules.accounting.models import Account, Company, JournalEntry, Period


def test_seed_accounting_demo_is_complete_and_idempotent(synced, provision):
    tenant = provision(slug="accdemo", modules=("accounting",))
    call_command("seed_accounting_demo", "accdemo")
    with tenant_context(tenant):
        co = Company.objects.get(code="MAIN")
        assert Account.objects.filter(company=co).count() >= 10  # starter chart
        assert Period.objects.filter(company=co).count() == 1
        assert Party.objects.count() == 3 and Item.objects.count() == 3
        assert JournalEntry.objects.filter(status=EntryStatus.POSTED.value).count() == 2
        assert JournalEntry.objects.filter(status=EntryStatus.PENDING_APPROVAL.value).count() == 1
        _cols, tb = ds.run_dataset("accounting.trial_balance", {}, perms={"accounting.read"})
        assert tb and sum(Decimal(r["debit"]) for r in tb) == sum(Decimal(r["credit"]) for r in tb)
    # second run is a no-op (no duplicate company or journals)
    call_command("seed_accounting_demo", "accdemo")
    with tenant_context(tenant):
        assert Company.objects.count() == 1 and JournalEntry.objects.count() == 3


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return encode_tenant_token(u.id, tenant.schema_name)


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def test_http_full_ledger_lifecycle_with_sod(synced, provision):
    slug = "accint"
    tenant = provision(slug=slug, modules=("accounting",))
    admin = _token(tenant, f"a@{slug}.test", ["accounting_admin"])
    approver = _token(tenant, f"b@{slug}.test", ["accounting_admin"])
    poster = _token(tenant, f"c@{slug}.test", ["accounting_admin"])

    r = _req("post", "/api/accounting/companies", admin, slug, {"code": "MAIN", "name": "Main"})
    assert r.status_code == 201, r.content
    cid = r.json()["id"]
    r = _req("post", f"/api/accounting/companies/{cid}/periods", admin, slug,
             {"fiscal_year": 2027, "start": "2027-01-01", "end": "2027-12-31"})
    assert r.status_code == 201, r.content
    r = _req("post", f"/api/accounting/companies/{cid}/journals", admin, slug,
             {"date": "2027-01-05", "memo": "test",
              "lines": [{"account_code": "5000", "debit": "500", "credit": "0"},
                        {"account_code": "2000", "debit": "0", "credit": "500"}]})
    assert r.status_code == 201, r.content
    jid = r.json()["id"]

    assert _req("post", f"/api/accounting/journals/{jid}/submit", admin, slug).status_code == 200
    # SoD over HTTP: the creator cannot approve, the approver cannot post.
    assert _req("post", f"/api/accounting/journals/{jid}/approve", admin, slug).status_code == 422
    assert _req("post", f"/api/accounting/journals/{jid}/approve", approver, slug).status_code == 200
    assert _req("post", f"/api/accounting/journals/{jid}/post", approver, slug).status_code == 422
    assert _req("post", f"/api/accounting/journals/{jid}/post", poster, slug).status_code == 200

    # trial balance through the reporting API balances
    r = _req("post", "/api/core/reporting/datasets/accounting.trial_balance/run", admin, slug, {})
    assert r.status_code == 200, r.content
    rows = r.json()["rows"]
    assert rows and sum(Decimal(x["debit"]) for x in rows) == sum(Decimal(x["credit"]) for x in rows)

    # reverse posts a mirror entry
    assert _req("post", f"/api/accounting/journals/{jid}/reverse", poster, slug).status_code == 200
    with tenant_context(tenant):
        assert JournalEntry.objects.filter(status=EntryStatus.REVERSED.value).count() == 1
        assert JournalEntry.objects.filter(reversal_of__isnull=False).count() == 1
