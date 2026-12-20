from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.api.security import encode_tenant_token
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from easybiz.core.workflow import commands


def _owner(provision, slug):
    provision(slug=slug)
    return (
        Client()
        .post(
            "/api/auth/login",
            data={"email": f"owner@{slug}.test", "password": "change-me-now"},
            content_type="application/json",
            HTTP_HOST=f"{slug}.localhost",
        )
        .json()["access_token"]
    )


def _req(method, path, token, slug, body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _limited(tenant, perms):
    with tenant_context(tenant):
        role = iam.create_role(tenant, "limited", perms, "")
        u = users.create_user("lim@x.test", tenant, password="change-me-now")
        UserRole.objects.create(user_id=u.id, role=role)
        return encode_tenant_token(u.id, tenant.schema_name)


def _def_body(**over):
    body = {
        "request_type": "payroll.run",
        "name": "Pay run approval",
        "is_active": True,
        "auto_approve_when_no_step": False,
        "steps": [
            {
                "order": 1,
                "name": "Manager",
                "condition": {},
                "approver_type": "role",
                "approver_ref": "hr_admin",
                "rule": "all_of",
                "min_approvals": 1,
                "on_empty": "block",
            }
        ],
    }
    body.update(over)
    return body


def test_create_and_list_definition(synced, provision):
    token = _owner(provision, "wf1")
    r = _req("post", "/api/core/workflow/definitions", token, "wf1", _def_body())
    assert r.status_code == 201
    listed = _req("get", "/api/core/workflow/definitions", token, "wf1").json()
    row = next(d for d in listed if d["request_type"] == "payroll.run")
    assert len(row["steps"]) == 1 and row["steps"][0]["approver_ref"] == "hr_admin"


def test_second_active_definition_rejected(synced, provision):
    token = _owner(provision, "wf2")
    assert _req("post", "/api/core/workflow/definitions", token, "wf2", _def_body()).status_code == 201
    r = _req("post", "/api/core/workflow/definitions", token, "wf2", _def_body(name="Dup"))
    assert r.status_code == 409


def test_bad_condition_rejected(synced, provision):
    token = _owner(provision, "wf3")
    body = _def_body()
    body["steps"][0]["condition"] = {"nonsense": True}
    assert _req("post", "/api/core/workflow/definitions", token, "wf3", body).status_code == 400


def test_register_defaults_create_missing_only(synced, provision):
    tenant = provision(slug="wf4")
    with tenant_context(tenant):
        spec = {"request_type": "hr.leave", "name": "Leave", "steps": [
            {"order": 1, "name": "Mgr", "approver_type": "employee_manager"}
        ]}
        commands.register_default_definitions([spec])
        commands.register_default_definitions([{**spec, "name": "Changed"}])
        from easybiz.core.workflow.models import WorkflowDefinition
        assert WorkflowDefinition.objects.get(request_type="hr.leave").name == "Leave"


def test_min_approvals_must_be_positive(synced, provision):
    token = _owner(provision, "wf6")
    body = _def_body()
    body["steps"][0]["min_approvals"] = 0
    assert _req("post", "/api/core/workflow/definitions", token, "wf6", body).status_code == 400


def test_admin_requires_permission(synced, provision):
    _owner(provision, "wf5")
    tenant = Tenant.objects.get(slug="wf5")
    tok = _limited(tenant, ["core.user.read"])
    assert _req("get", "/api/core/workflow/definitions", tok, "wf5").status_code == 403


def test_get_definition_by_id_and_404(synced, provision):
    import uuid

    token = _owner(provision, "wfg")
    created = _req("post", "/api/core/workflow/definitions", token, "wfg", _def_body()).json()
    got = _req("get", f"/api/core/workflow/definitions/{created['id']}", token, "wfg")
    assert got.status_code == 200 and got.json()["request_type"] == "payroll.run"
    missing = _req("get", f"/api/core/workflow/definitions/{uuid.uuid4()}", token, "wfg")
    assert missing.status_code == 404


def test_menu_includes_workflows_only_for_manage_holder(synced, provision):
    from easybiz.core.iam.service import menu_for

    tenant = provision(slug="wfm")
    with tenant_context(tenant):
        with_perm = {i["route"] for i in menu_for(tenant, {"core.workflow.manage"})}
        without = {i["route"] for i in menu_for(tenant, {"core.user.read"})}
    assert "/workflows" in with_perm
    assert "/workflows" not in without


def test_hr_admin_role_holds_workflow_manage(synced, provision):
    from easybiz.core.iam.models import Role, RolePermission

    tenant = provision(slug="wfh", modules=("hr",))
    with tenant_context(tenant):
        role = Role.objects.get(name="hr_admin")
        grants = RolePermission.objects.filter(role=role, permission="core.workflow.manage")
        assert grants.count() == 1  # granted once, idempotent (no duplicate)


def test_list_request_types_exposes_context_keys(synced, provision):
    token = _owner(provision, "wfrt")
    types = _req("get", "/api/core/workflow/request-types", token, "wfrt").json()
    by = {t["request_type"]: t["context_keys"] for t in types}
    assert "hr.leave" in by and "employee_name" in by["hr.leave"]
    assert "timesheets.entry" in by and "hours" in by["timesheets.entry"]
