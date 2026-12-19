from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.contracts import EmployeePayDetails
from easybiz.core.events.models import OutboxEvent
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.kernel import capabilities
from easybiz.core.users import service as users
from tests.test_hr_positions_api import _get, _post, _setup


def _emp(owner, slug, national_id=""):
    body = {"employee_no": "E-1", "first_name": "A", "last_name": "B", "hire_date": "2026-01-15"}
    if national_id:
        body["national_id"] = national_id
    return _post("/api/hr/employees", owner, body, slug=slug).json()["id"]


def _acct(**over):
    body = {"bank_name": "HBL", "account_title": "A B", "account_number": "123", "iban": "", "is_primary": True}
    body.update(over)
    return body


def _role_token(tenant, slug, perms, name="limited"):
    with tenant_context(tenant):
        role = iam.create_role(tenant, name, perms, "")
        u = users.create_user(f"{name}@{slug}.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=u.id, role=role)
        return encode_tenant_token(u.id, tenant.schema_name)


def test_add_then_approve_publishes_events(synced, provision):
    tenant, owner = _setup(provision, "ba1")
    eid = _emp(owner, "ba1")
    with tenant_context(tenant):
        base = OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count()
    r = _post(f"/api/hr/employees/{eid}/bank-accounts", owner, _acct(), slug="ba1")
    assert r.status_code == 201 and r.json()["is_approved"] is False
    acct_id = r.json()["id"]
    with tenant_context(tenant):
        assert OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count() == base + 1
    ap = _post(f"/api/hr/bank-accounts/{acct_id}/approve", owner, {}, slug="ba1")
    assert ap.status_code == 200 and ap.json()["is_approved"] is True and ap.json()["approved_by"]
    with tenant_context(tenant):
        assert OutboxEvent.objects.filter(name="hr.employee.payment_details_changed").count() == base + 2


def test_pay_details_returns_only_approved(synced, provision):
    tenant, owner = _setup(provision, "ba2")
    eid = _emp(owner, "ba2", national_id="CNIC-9")
    a1 = _post(f"/api/hr/employees/{eid}/bank-accounts", owner, _acct(account_number="111"), slug="ba2").json()["id"]
    _post(f"/api/hr/employees/{eid}/bank-accounts", owner, _acct(account_number="222", is_primary=False), slug="ba2")
    _post(f"/api/hr/bank-accounts/{a1}/approve", owner, {}, slug="ba2")
    with tenant_context(tenant):
        import uuid
        pd = capabilities.get(EmployeePayDetails).get(uuid.UUID(eid))
        assert pd.national_id == "CNIC-9"
        assert [a.account_number for a in pd.accounts] == ["111"]  # only the approved one


def test_pay_details_endpoint_gated(synced, provision):
    tenant, owner = _setup(provision, "ba3")
    eid = _emp(owner, "ba3", national_id="CNIC-3")
    nogrant = _role_token(tenant, "ba3", ["hr.employee.read"], name="nogrant")
    assert _get(f"/api/hr/employees/{eid}/pay-details", nogrant, slug="ba3").status_code == 403
    grant = _role_token(tenant, "ba3", ["hr.paydetails.read"], name="grant")
    r = _get(f"/api/hr/employees/{eid}/pay-details", grant, slug="ba3")
    assert r.status_code == 200 and r.json()["national_id"] == "CNIC-3"


def test_approve_requires_approve_permission(synced, provision):
    tenant, owner = _setup(provision, "ba4")
    eid = _emp(owner, "ba4")
    acct_id = _post(f"/api/hr/employees/{eid}/bank-accounts", owner, _acct(), slug="ba4").json()["id"]
    maker = _role_token(tenant, "ba4", ["hr.bankaccount.manage"])
    assert _post(f"/api/hr/bank-accounts/{acct_id}/approve", maker, {}, slug="ba4").status_code == 403


def test_second_primary_rejected(synced, provision):
    tenant, owner = _setup(provision, "ba5")
    eid = _emp(owner, "ba5")
    assert _post(f"/api/hr/employees/{eid}/bank-accounts", owner, _acct(account_number="1"), slug="ba5").status_code == 201
    r = _post(f"/api/hr/employees/{eid}/bank-accounts", owner, _acct(account_number="2"), slug="ba5")
    assert r.status_code in (409, 422)
