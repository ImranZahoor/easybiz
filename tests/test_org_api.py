import uuid

from django.db import connection
from django.test import Client
from django_tenants.utils import tenant_context

from easybiz.core.tenancy.models import Tenant
from easybiz.core.users import service as users
from tests.test_core_modules_api import _token
from tests.test_core_roles_write_api import _limited_token


def _req(method, path, token, slug="acme", body=None):
    kw = {"HTTP_HOST": f"{slug}.localhost", "HTTP_AUTHORIZATION": f"Bearer {token}"}
    if body is not None:
        kw["data"] = body
        kw["content_type"] = "application/json"
    return getattr(Client(), method)(path, **kw)


def _user(tenant, email):
    with tenant_context(tenant):
        return users.create_user(email, tenant, password="change-me-now")


def test_create_root_and_child_nest_in_tree(synced, provision):
    token = _token(provision, slug="org1")

    root = _req("post", "/api/core/org-units", token, "org1", {"name": "Acme"})
    assert root.status_code == 201
    root_id = root.json()["id"]

    child = _req(
        "post", "/api/core/org-units", token, "org1", {"name": "Sales", "parent_id": root_id}
    )
    assert child.status_code == 201
    child_id = child.json()["id"]

    tree = _req("get", "/api/core/org-units", token, "org1").json()
    node = next(n for n in tree if n["id"] == root_id)
    assert node["name"] == "Acme"
    assert node["parent_id"] is None
    assert node["manager"] is None
    assert node["member_count"] == 0
    assert node["children"][0]["id"] == child_id


def test_rename_reparent_and_delete(synced, provision):
    token = _token(provision, slug="org2")

    root = _req("post", "/api/core/org-units", token, "org2", {"name": "Acme"}).json()
    a = _req("post", "/api/core/org-units", token, "org2", {"name": "A"}).json()
    b = _req(
        "post", "/api/core/org-units", token, "org2", {"name": "B", "parent_id": a["id"]}
    ).json()

    renamed = _req("patch", f"/api/core/org-units/{b['id']}", token, "org2", {"name": "B2"})
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "B2"

    reparented = _req(
        "patch",
        f"/api/core/org-units/{b['id']}",
        token,
        "org2",
        {"parent_id": root["id"]},
    )
    assert reparented.status_code == 200
    assert reparented.json()["parent_id"] == root["id"]

    deleted = _req("delete", f"/api/core/org-units/{b['id']}", token, "org2")
    assert deleted.status_code == 204
    tree = _req("get", "/api/core/org-units", token, "org2").json()
    all_ids = {n["id"] for n in tree} | {c["id"] for n in tree for c in n["children"]}
    assert b["id"] not in all_ids


def test_set_manager_and_members_with_labels(synced, provision):
    token = _token(provision, slug="org3")
    tenant = Tenant.objects.get(slug="org3")
    mgr = _user(tenant, "mgr@org3.test")
    m1 = _user(tenant, "m1@org3.test")
    m2 = _user(tenant, "m2@org3.test")

    unit = _req("post", "/api/core/org-units", token, "org3", {"name": "Sales"}).json()

    set_mgr = _req(
        "patch",
        f"/api/core/org-units/{unit['id']}",
        token,
        "org3",
        {"manager_id": str(mgr.id)},
    )
    assert set_mgr.status_code == 200
    assert set_mgr.json()["manager"]["id"] == str(mgr.id)
    assert set_mgr.json()["manager"]["label"]  # a human label, not a bare id

    set_members = _req(
        "put",
        f"/api/core/org-units/{unit['id']}/members",
        token,
        "org3",
        {"user_ids": [str(m1.id), str(m2.id)]},
    )
    assert set_members.status_code == 200
    body = set_members.json()
    assert body["member_count"] == 2
    assert {m["id"] for m in body["members"]} == {str(m1.id), str(m2.id)}
    assert all(m["label"] for m in body["members"])

    # clearing the manager is allowed
    cleared = _req(
        "patch", f"/api/core/org-units/{unit['id']}", token, "org3", {"manager_id": None}
    )
    assert cleared.json()["manager"] is None


def test_reparent_into_descendant_is_409(synced, provision):
    token = _token(provision, slug="org4")
    root = _req("post", "/api/core/org-units", token, "org4", {"name": "Acme"}).json()
    child = _req(
        "post", "/api/core/org-units", token, "org4", {"name": "Sales", "parent_id": root["id"]}
    ).json()

    resp = _req(
        "patch",
        f"/api/core/org-units/{root['id']}",
        token,
        "org4",
        {"parent_id": child["id"]},
    )
    assert resp.status_code == 409


def test_delete_unit_with_children_is_409(synced, provision):
    token = _token(provision, slug="org5")
    root = _req("post", "/api/core/org-units", token, "org5", {"name": "Acme"}).json()
    _req("post", "/api/core/org-units", token, "org5", {"name": "Sales", "parent_id": root["id"]})

    resp = _req("delete", f"/api/core/org-units/{root['id']}", token, "org5")
    assert resp.status_code == 409


def test_manager_and_member_must_be_tenant_users(synced, provision):
    token = _token(provision, slug="org6")
    unit = _req("post", "/api/core/org-units", token, "org6", {"name": "Sales"}).json()
    outsider_id = str(uuid.uuid4())

    bad_manager = _req(
        "patch",
        f"/api/core/org-units/{unit['id']}",
        token,
        "org6",
        {"manager_id": outsider_id},
    )
    assert 400 <= bad_manager.status_code < 500

    bad_members = _req(
        "put",
        f"/api/core/org-units/{unit['id']}/members",
        token,
        "org6",
        {"user_ids": [outsider_id]},
    )
    assert 400 <= bad_members.status_code < 500


def test_permission_gating(synced, provision):
    token = _token(provision, slug="org7")
    tenant = Tenant.objects.get(slug="org7")
    unit = _req("post", "/api/core/org-units", token, "org7", {"name": "Sales"}).json()

    connection.set_schema_to_public()  # in-process HTTP left t_org7; provisioning needs public
    no_perms = _limited_token(provision(slug="org7n"), [])
    assert _req("get", "/api/core/org-units", no_perms, "org7n").status_code == 403
    assert _req("post", "/api/core/org-units", no_perms, "org7n", {"name": "X"}).status_code == 403

    read_only = _limited_token(tenant, ["core.org.read"])
    assert _req("get", "/api/core/org-units", read_only, "org7").status_code == 200
    assert _req("post", "/api/core/org-units", read_only, "org7", {"name": "X"}).status_code == 403
    assert (
        _req(
            "patch",
            f"/api/core/org-units/{unit['id']}",
            read_only,
            "org7",
            {"name": "X"},
        ).status_code
        == 403
    )
    assert _req("delete", f"/api/core/org-units/{unit['id']}", read_only, "org7").status_code == 403
    assert (
        _req(
            "put",
            f"/api/core/org-units/{unit['id']}/members",
            read_only,
            "org7",
            {"user_ids": []},
        ).status_code
        == 403
    )


def test_org_unit_kind_create_default_patch_and_invalid(synced, provision):
    token = _token(provision, slug="orgk")
    # explicit kind persists
    div = _req("post", "/api/core/org-units", token, "orgk", {"name": "Sales", "kind": "division"})
    assert div.status_code == 201 and div.json()["kind"] == "division"
    # omitted kind defaults to department
    dept = _req("post", "/api/core/org-units", token, "orgk", {"name": "Platform"})
    assert dept.json()["kind"] == "department"
    # every tree node exposes a kind
    tree = _req("get", "/api/core/org-units", token, "orgk").json()
    assert all(n["kind"] in {"company", "division", "department", "team"} for n in tree)
    # PATCH changes the kind
    patched = _req("patch", f"/api/core/org-units/{dept.json()['id']}", token, "orgk", {"kind": "team"})
    assert patched.status_code == 200 and patched.json()["kind"] == "team"
    # invalid kind rejected on both create and PATCH
    bad = _req("post", "/api/core/org-units", token, "orgk", {"name": "X", "kind": "guild"})
    assert bad.status_code == 422
    bad_patch = _req("patch", f"/api/core/org-units/{dept.json()['id']}", token, "orgk", {"kind": "guild"})
    assert bad_patch.status_code == 422
