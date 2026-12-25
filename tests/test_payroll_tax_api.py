import json

from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users

RULE_SET = {
    "country": "PK", "tax_year_start": "2027-07-01", "tax_year_end": "2028-06-30",
    "method": "cumulative_averaging", "periods_per_year": 12, "surcharge_rate": "0.09",
    "surcharge_threshold": "10000000", "rounding": "1", "note": "test",
    "slabs": [{"lower": "0", "base_tax": "0", "rate": "0", "order": 0},
              {"lower": "600000", "base_tax": "0", "rate": "0.01", "order": 1}],
}


def _owner(provision, slug):
    provision(slug=slug, modules=("hr", "payroll"))
    return Client().post("/api/auth/login",
                         data={"email": f"owner@{slug}.test", "password": "change-me-now"},
                         content_type="application/json", HTTP_HOST=f"{slug}.localhost").json()["access_token"]


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = json.dumps(body)
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _token(tenant, email, roles):
    with tenant_context(tenant):
        u = users.create_user(email, tenant, password="change-me-now")
        iam.set_user_roles(u.id, roles)
        return encode_tenant_token(u.id, tenant.schema_name)


def test_create_get_and_activate_rule_set(synced, provision):
    token = _owner(provision, "txa1")
    created = _req("post", "/api/payroll/tax/rule-sets", token, "txa1", RULE_SET)
    assert created.status_code == 201
    rid = created.json()["id"]
    got = _req("get", f"/api/payroll/tax/rule-sets/{rid}", token, "txa1").json()
    assert len(got["slabs"]) == 2 and got["active"] is False
    activated = _req("post", f"/api/payroll/tax/rule-sets/{rid}/activate", token, "txa1").json()
    assert activated["active"] is True


def test_statutory_scheme_versions_crud(synced, provision):
    token = _owner(provision, "txa2")
    v1 = {"code": "essi", "name": "ESSI", "enabled": True, "base": "basic",
          "employee_rate": "0.01", "employer_rate": "0.06", "effective_from": "2026-01-01"}
    created = _req("post", "/api/payroll/statutory/schemes", token, "txa2", v1)
    assert created.status_code == 201
    sid = created.json()["id"]
    # a second version with the same effective_from is rejected
    assert _req("post", "/api/payroll/statutory/schemes", token, "txa2", v1).status_code == 409
    # a new effective-dated version is its own record (history preserved)
    v2 = {**v1, "effective_from": "2027-01-01", "employee_rate": "0.02"}
    assert _req("post", "/api/payroll/statutory/schemes", token, "txa2", v2).status_code == 201
    # edit the first version by id
    assert _req("put", f"/api/payroll/statutory/schemes/{sid}", token, "txa2", {**v1, "enabled": False}).json()["enabled"] is False
    essi = [s for s in _req("get", "/api/payroll/statutory/schemes", token, "txa2").json() if s["code"] == "essi"]
    assert len(essi) == 2  # both versions kept
    # delete a version
    assert _req("delete", f"/api/payroll/statutory/schemes/{sid}", token, "txa2").status_code == 200
    essi = [s for s in _req("get", "/api/payroll/statutory/schemes", token, "txa2").json() if s["code"] == "essi"]
    assert len(essi) == 1


def test_zero_periods_rejected(synced, provision):
    token = _owner(provision, "txa4")
    bad = {**RULE_SET, "periods_per_year": 0}
    assert _req("post", "/api/payroll/tax/rule-sets", token, "txa4", bad).status_code == 422


def test_activate_deactivates_overlapping(synced, provision):
    token = _owner(provision, "txa5")
    a = _req("post", "/api/payroll/tax/rule-sets", token, "txa5", RULE_SET).json()
    _req("post", f"/api/payroll/tax/rule-sets/{a['id']}/activate", token, "txa5")
    b = _req("post", "/api/payroll/tax/rule-sets", token, "txa5",
             {**RULE_SET, "tax_year_start": "2027-01-01", "tax_year_end": "2027-12-31"}).json()
    _req("post", f"/api/payroll/tax/rule-sets/{b['id']}/activate", token, "txa5")
    sets = {r["id"]: r["active"] for r in _req("get", "/api/payroll/tax/rule-sets", token, "txa5").json()}
    assert sets[b["id"]] is True and sets[a["id"]] is False  # activating B deactivated A (same country)


def test_tax_endpoints_gated(synced, provision):
    _owner(provision, "txa3")
    tenant = Tenant.objects.get(slug="txa3")
    tok = _token(tenant, "limited@txa3.test", [])
    assert _req("get", "/api/payroll/tax/rule-sets", tok, "txa3").status_code == 403
    assert _req("post", "/api/payroll/tax/rule-sets", tok, "txa3", RULE_SET).status_code == 403
