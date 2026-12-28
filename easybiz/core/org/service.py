from __future__ import annotations

from uuid import UUID

from django.db import connection, transaction
from django.db.models import Count

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.core.org.models import ORG_UNIT_KINDS, OrgUnit, OrgUnitMember
from easybiz.core.users.models import Membership


class OrgError(DomainError):
    """An invalid org-unit operation (maps to HTTP 422)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, 422)


def _is_tenant_user(user_id) -> bool:
    return Membership.objects.filter(
        user_id=user_id, tenant=connection.tenant, is_active=True
    ).exists()


def _assert_tenant_user(user_id, role: str) -> None:
    if not _is_tenant_user(user_id):
        raise OrgError(f"{role} must be an active user of this tenant")


def get_unit(unit_id) -> OrgUnit:
    unit = OrgUnit.objects.filter(id=unit_id).first()
    if unit is None:
        raise DomainError("org unit not found", 404)
    return unit


def ancestors(unit_id) -> list[OrgUnit]:
    """The unit's parent chain, nearest first (unit itself excluded); cycle-safe."""
    unit = get_unit(unit_id)
    chain: list[OrgUnit] = []
    seen = {unit.id}
    current = unit.parent
    while current is not None and current.id not in seen:
        chain.append(current)
        seen.add(current.id)
        current = current.parent
    return chain


def would_cycle(unit_id, new_parent_id) -> bool:
    """True if making ``new_parent_id`` the parent of ``unit_id`` would form a cycle."""
    if new_parent_id is None:
        return False
    if new_parent_id == unit_id:
        return True
    return unit_id in {a.id for a in ancestors(new_parent_id)}


def tree() -> list[dict]:
    """All units as a nested tree (roots first); each node has id/name/kind/parent_id/manager_id/
    member_count/children."""
    units = list(OrgUnit.objects.order_by("name"))
    counts = dict(
        OrgUnitMember.objects.values("org_unit_id")
        .annotate(n=Count("id"))
        .values_list("org_unit_id", "n")
    )
    nodes = {
        u.id: {
            "id": u.id,
            "name": u.name,
            "parent_id": u.parent_id,
            "manager_id": u.manager_id,
            "kind": u.kind,
            "member_count": counts.get(u.id, 0),
            "children": [],
        }
        for u in units
    }
    roots: list[dict] = []
    for u in units:
        node = nodes[u.id]
        if u.parent_id is None:
            roots.append(node)
        else:
            nodes[u.parent_id]["children"].append(node)
    return roots


def _clean_name(name: str) -> str:
    cleaned = (name or "").strip()
    if not cleaned:
        raise OrgError("name is required")
    return cleaned


def _clean_kind(kind: str) -> str:
    if kind not in ORG_UNIT_KINDS:
        raise OrgError(f"kind must be one of {', '.join(ORG_UNIT_KINDS)}")
    return kind


def create_unit(
    name: str, parent_id=None, kind: str = "department", actor_id: UUID | None = None
) -> OrgUnit:
    name = _clean_name(name)
    kind = _clean_kind(kind)
    parent = get_unit(parent_id) if parent_id else None
    unit = OrgUnit.objects.create(name=name, kind=kind, parent=parent)
    audit.record(
        actor_id,
        "org_unit.created",
        entity="org_unit",
        entity_id=str(unit.id),
        after={"name": name, "kind": kind, "parent_id": str(parent_id) if parent_id else None},
    )
    return unit


def set_kind(unit_id, kind: str, actor_id: UUID | None = None) -> OrgUnit:
    kind = _clean_kind(kind)
    unit = get_unit(unit_id)
    before = unit.kind
    unit.kind = kind
    unit.save(update_fields=["kind"])
    audit.record(
        actor_id,
        "org_unit.kind_changed",
        entity="org_unit",
        entity_id=str(unit_id),
        before={"kind": before},
        after={"kind": kind},
    )
    return unit


def rename_unit(unit_id, name: str, actor_id: UUID | None = None) -> OrgUnit:
    name = _clean_name(name)
    unit = get_unit(unit_id)
    before = unit.name
    unit.name = name
    unit.save(update_fields=["name"])
    audit.record(
        actor_id,
        "org_unit.renamed",
        entity="org_unit",
        entity_id=str(unit_id),
        before={"name": before},
        after={"name": name},
    )
    return unit


def reparent_unit(unit_id, new_parent_id, actor_id: UUID | None = None) -> OrgUnit:
    unit = get_unit(unit_id)
    if would_cycle(unit_id, new_parent_id):
        raise DomainError("reparenting would create a cycle", 409)
    new_parent = get_unit(new_parent_id) if new_parent_id else None
    before = unit.parent_id
    unit.parent = new_parent
    unit.save(update_fields=["parent"])
    audit.record(
        actor_id,
        "org_unit.reparented",
        entity="org_unit",
        entity_id=str(unit_id),
        before={"parent_id": str(before) if before else None},
        after={"parent_id": str(new_parent_id) if new_parent_id else None},
    )
    return unit


def set_manager(unit_id, manager_id, actor_id: UUID | None = None) -> OrgUnit:
    unit = get_unit(unit_id)
    if manager_id is not None:
        _assert_tenant_user(manager_id, "the manager")
    before = unit.manager_id
    unit.manager_id = manager_id
    unit.save(update_fields=["manager_id"])
    audit.record(
        actor_id,
        "org_unit.manager_set",
        entity="org_unit",
        entity_id=str(unit_id),
        before={"manager_id": str(before) if before else None},
        after={"manager_id": str(manager_id) if manager_id else None},
    )
    return unit


def delete_unit(unit_id, actor_id: UUID | None = None) -> None:
    unit = get_unit(unit_id)
    if OrgUnit.objects.filter(parent_id=unit_id).exists():
        raise DomainError("org unit has child units; move or delete them first", 409)
    name = unit.name
    unit.delete()  # cascades OrgUnitMember
    audit.record(
        actor_id,
        "org_unit.deleted",
        entity="org_unit",
        entity_id=str(unit_id),
        before={"name": name},
    )


def set_members(unit_id, user_ids, actor_id: UUID | None = None) -> None:
    """Replace the unit's member list; each id must be a tenant user and is moved off any
    prior unit."""
    unit = get_unit(unit_id)
    ids = list(dict.fromkeys(user_ids))
    for uid in ids:
        _assert_tenant_user(uid, "each member")
    with transaction.atomic():
        OrgUnitMember.objects.filter(org_unit=unit).exclude(user_id__in=ids).delete()
        OrgUnitMember.objects.filter(user_id__in=ids).delete()
        OrgUnitMember.objects.bulk_create(
            [OrgUnitMember(org_unit=unit, user_id=uid) for uid in ids]
        )
    audit.record(
        actor_id,
        "org_unit.members_set",
        entity="org_unit",
        entity_id=str(unit_id),
        after={"user_ids": [str(uid) for uid in ids]},
    )


def add_member(unit_id, user_id, actor_id: UUID | None = None) -> None:
    """Assign a user to the unit, moving them off any prior unit (one unit per user)."""
    unit = get_unit(unit_id)
    _assert_tenant_user(user_id, "the member")
    OrgUnitMember.objects.filter(user_id=user_id).delete()
    OrgUnitMember.objects.create(org_unit=unit, user_id=user_id)
    audit.record(
        actor_id,
        "org_unit.member_added",
        entity="org_unit",
        entity_id=str(unit_id),
        after={"user_id": str(user_id)},
    )


def remove_member(unit_id, user_id, actor_id: UUID | None = None) -> None:
    OrgUnitMember.objects.filter(org_unit_id=unit_id, user_id=user_id).delete()
    audit.record(
        actor_id,
        "org_unit.member_removed",
        entity="org_unit",
        entity_id=str(unit_id),
        before={"user_id": str(user_id)},
    )


def unit_for_user(user_id) -> OrgUnit | None:
    member = OrgUnitMember.objects.filter(user_id=user_id).select_related("org_unit").first()
    return member.org_unit if member else None
