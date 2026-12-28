import uuid

import pytest
from django_tenants.utils import tenant_context

from easybiz.core.errors import DomainError
from easybiz.core.org import service as org
from easybiz.core.org.service import OrgError
from easybiz.core.users import service as users


def _user(tenant, email):
    with tenant_context(tenant):
        return users.create_user(email, tenant, password="change-me-now")


def test_blank_unit_name_rejected(db_tenant):
    with tenant_context(db_tenant):
        with pytest.raises(OrgError):
            org.create_unit("   ")
        unit = org.create_unit("Acme")
        with pytest.raises(OrgError):
            org.rename_unit(unit.id, "")


def test_tree_ancestors_and_cycles(db_tenant):
    with tenant_context(db_tenant):
        root = org.create_unit("Acme")
        div = org.create_unit("Sales", parent_id=root.id)
        team = org.create_unit("EMEA", parent_id=div.id)

        chain = org.ancestors(team.id)
        assert [u.id for u in chain] == [div.id, root.id]
        assert org.ancestors(root.id) == []

        node = org.tree()[0]
        assert node["id"] == root.id
        assert node["children"][0]["id"] == div.id
        assert node["children"][0]["children"][0]["id"] == team.id

        assert org.would_cycle(root.id, team.id) is True  # own descendant as parent
        assert org.would_cycle(root.id, root.id) is True  # self
        assert org.would_cycle(team.id, None) is False
        assert org.would_cycle(team.id, root.id) is False  # root is an ancestor, not a cycle


def test_reparent_rejects_cycle(db_tenant):
    with tenant_context(db_tenant):
        root = org.create_unit("Acme")
        div = org.create_unit("Sales", parent_id=root.id)
        with pytest.raises(DomainError) as exc:
            org.reparent_unit(root.id, div.id)
        assert exc.value.status == 409


def test_delete_blocked_with_children_allowed_without(db_tenant):
    with tenant_context(db_tenant):
        root = org.create_unit("Acme")
        div = org.create_unit("Sales", parent_id=root.id)
        with pytest.raises(DomainError) as exc:
            org.delete_unit(root.id)
        assert exc.value.status == 409
        org.delete_unit(div.id)  # leaf, ok
        assert org.get_unit(root.id) is not None
        with pytest.raises(DomainError):
            org.get_unit(div.id)


def test_one_primary_unit_per_user_moves_on_reassignment(provision):
    tenant = provision(slug="orgu1")
    u = _user(tenant, "m@orgu1.test")
    with tenant_context(tenant):
        a = org.create_unit("A")
        b = org.create_unit("B")
        org.add_member(a.id, u.id)
        assert org.unit_for_user(u.id).id == a.id

        org.add_member(b.id, u.id)  # moving the user to B removes them from A
        assert org.unit_for_user(u.id).id == b.id
        tree_by_id = {n["id"]: n for n in org.tree()}
        assert tree_by_id[a.id]["member_count"] == 0
        assert tree_by_id[b.id]["member_count"] == 1


def test_set_members_replaces_full_list_and_moves_users(provision):
    tenant = provision(slug="orgu2")
    u1 = _user(tenant, "u1@orgu2.test")
    u2 = _user(tenant, "u2@orgu2.test")
    with tenant_context(tenant):
        a = org.create_unit("A")
        b = org.create_unit("B")
        org.set_members(a.id, [u1.id, u2.id])
        assert {m.id for m in [org.unit_for_user(u1.id), org.unit_for_user(u2.id)]} == {a.id}

        org.set_members(b.id, [u2.id])  # u2 moves to B; u1 untouched, still in A
        assert org.unit_for_user(u2.id).id == b.id
        assert org.unit_for_user(u1.id).id == a.id

        org.set_members(a.id, [])  # clearing A's members
        assert org.unit_for_user(u1.id) is None


def test_manager_and_member_must_be_tenant_users(provision):
    tenant = provision(slug="orgu3")
    other_tenant = provision(slug="orgu3b")
    outsider = _user(other_tenant, "out@orgu3b.test")
    with tenant_context(tenant):
        a = org.create_unit("A")
        with pytest.raises(OrgError):
            org.set_manager(a.id, outsider.id)
        with pytest.raises(OrgError):
            org.add_member(a.id, outsider.id)
        with pytest.raises(OrgError):
            org.add_member(a.id, uuid.uuid4())  # unknown user entirely

        member = _user(tenant, "m@orgu3.test")
        org.set_manager(a.id, member.id)
        assert org.get_unit(a.id).manager_id == member.id
        org.set_manager(a.id, None)  # clearing is always allowed
        assert org.get_unit(a.id).manager_id is None


def test_create_unit_with_kind_and_default(db_tenant):
    with tenant_context(db_tenant):
        div = org.create_unit("Sales", kind="division")
        assert div.kind == "division"
        # default when omitted is department
        dept = org.create_unit("Platform")
        assert dept.kind == "department"
        # a row created without going through create_unit still defaults
        from easybiz.core.org.models import OrgUnit
        raw = OrgUnit.objects.create(name="Legacy")
        assert raw.kind == "department"


def test_create_unit_rejects_invalid_kind(db_tenant):
    with tenant_context(db_tenant):
        with pytest.raises(OrgError):
            org.create_unit("Weird", kind="guild")


def test_set_kind_changes_and_validates(db_tenant):
    with tenant_context(db_tenant):
        unit = org.create_unit("Acme", kind="company")
        org.set_kind(unit.id, "division")
        unit.refresh_from_db()
        assert unit.kind == "division"
        with pytest.raises(OrgError):
            org.set_kind(unit.id, "nonsense")


def test_tree_nodes_carry_kind(db_tenant):
    with tenant_context(db_tenant):
        root = org.create_unit("Acme", kind="company")
        org.create_unit("Platform", parent_id=root.id, kind="department")
        node = org.tree()[0]
        assert node["kind"] == "company"
        assert node["children"][0]["kind"] == "department"
