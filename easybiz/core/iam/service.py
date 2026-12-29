from __future__ import annotations

import hashlib
import hmac
import secrets

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from easybiz.core.audit import service as audit
from easybiz.core.catalog.models import Permission
from easybiz.core.errors import DomainError
from easybiz.core.events import service as events
from easybiz.core.iam import cache, policy
from easybiz.core.iam.enums import PolicyEffect
from easybiz.core.iam.models import ApiKey, Policy, Role, RolePermission, UserAttribute, UserRole
from easybiz.core.kernel import state
from easybiz.core.kernel.registry import registry


class RoleError(DomainError):
    """Invalid role definition or assignment (maps to HTTP 422)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, 422)


def _ancestors(role: Role) -> list[Role]:
    """A role's parent chain (cycle-safe: stops if a role repeats)."""
    chain: list[Role] = []
    seen = {role.id}
    current = role.parent
    while current is not None and current.id not in seen:
        chain.append(current)
        seen.add(current.id)
        current = current.parent
    return chain


def effective_codes(role: Role) -> set[str]:
    """A role's own permission codes unioned with all its ancestors'."""
    role_ids = [role.id, *(a.id for a in _ancestors(role))]
    return set(
        RolePermission.objects.filter(role_id__in=role_ids).values_list("permission", flat=True)
    )


def would_cycle(role: Role, new_parent: Role | None) -> bool:
    """True if making ``new_parent`` the parent of ``role`` would form a cycle."""
    if new_parent is None:
        return False
    if new_parent.id == role.id:
        return True
    return role.id in {a.id for a in _ancestors(new_parent)}


def permissions_for(user_id) -> set[str]:
    """Union of the effective (own + inherited) permission codes of the user's roles."""
    roles = Role.objects.filter(assignments__user_id=user_id).select_related("parent").distinct()
    perms: set[str] = set()
    for role in roles:
        perms |= effective_codes(role)
    return perms


def has_permission(perms: set[str], code: str) -> bool:
    """True if the set grants ``code`` via ``*``, an exact match, or a ``module.*`` prefix."""
    if "*" in perms or code in perms:
        return True
    return f"{code.split('.')[0]}.*" in perms


# --- ABAC (F14b): policies layered after the RBAC gate -----------------------


def subject_attrs(user_id) -> dict:
    """The user's attribute map (e.g. ``{"approval_limit": 8}``) for policy subjects."""
    return dict(UserAttribute.objects.filter(user_id=user_id).values_list("key", "value"))


def active_policy_dicts() -> list[dict]:
    """Active policies as plain dicts (cacheable), highest priority first."""
    return [
        {
            "id": str(p.id),
            "permission": p.permission,
            "effect": p.effect,
            "condition": p.condition,
            "priority": p.priority,
        }
        for p in Policy.objects.filter(is_active=True).order_by("-priority")
    ]


def _policy_matches_permission(policy_permission: str, permission: str) -> bool:
    """A policy applies to ``permission`` by exact match or a ``<prefix>.*`` group."""
    if policy_permission == permission:
        return True
    if policy_permission.endswith(".*"):
        return permission == policy_permission[:-2] or permission.startswith(policy_permission[:-1])
    return False


def _abac_decision(policy_dicts, permission: str, env: dict) -> tuple[bool, str | None, str]:
    """Deny-overrides, allow-required-if-any, over already-fetched policy dicts."""
    matching = [p for p in policy_dicts if _policy_matches_permission(p["permission"], permission)]
    denies = sorted(
        (p for p in matching if p["effect"] == PolicyEffect.DENY_IF),
        key=lambda d: -d["priority"],
    )
    allows = sorted(
        (p for p in matching if p["effect"] == PolicyEffect.ALLOW_IF),
        key=lambda a: -a["priority"],
    )
    for p in denies:
        if policy.evaluate_condition(p["condition"], env):
            return False, p["id"], "denied by deny_if policy"
    if allows:
        for p in allows:
            if policy.evaluate_condition(p["condition"], env):
                return True, p["id"], "allowed by allow_if policy"
        return False, None, "no allow_if matched"
    return True, None, "no policy applies"


def authorize(
    user_id, permission: str, resource: dict | None = None, context: dict | None = None
) -> bool:
    """RBAC must grant first; then ABAC policies decide (deny-overrides, allow-required)."""
    if not has_permission(cache.cached_permissions_for(user_id), permission):
        return False
    env = {
        "subject": cache.cached_subject_attrs(user_id),
        "resource": resource or {},
        "context": context or {},
    }
    allowed, _, _ = _abac_decision(cache.cached_active_policies(), permission, env)
    return allowed


def user_attributes(user_id) -> dict:
    """Admin read of a user's attribute map (same data as ``subject_attrs``)."""
    return subject_attrs(user_id)


def _assert_policy_permission(tenant, permission: str) -> None:
    """A policy's permission must be a real tenant permission or an enabled ``module.*`` group."""
    if permission.endswith(".*"):
        prefix = permission[:-2]
        if prefix != "core" and prefix not in state.enabled_module_ids(tenant):
            raise policy.PolicyError(f"unknown or disabled module group {permission!r}")
    elif permission not in assignable_permissions(tenant):
        raise policy.PolicyError(f"unknown or disabled permission {permission!r}")


def _coerce_effect(effect) -> PolicyEffect:
    try:
        return PolicyEffect(effect)
    except ValueError as exc:
        raise policy.PolicyError(f"unknown effect {effect!r}") from exc


def get_policy(policy_id) -> Policy:
    pol = Policy.objects.filter(id=policy_id).first()
    if pol is None:
        raise DomainError("policy not found", 404)
    return pol


def list_policies() -> list[Policy]:
    return list(Policy.objects.order_by("-priority", "permission"))


def create_policy(
    tenant, *, permission, effect, condition, priority=0, description="", actor_id
) -> Policy:
    """Create an ABAC policy after validating its permission, effect, and condition tree."""
    _assert_policy_permission(tenant, permission)
    effect = _coerce_effect(effect)
    policy.validate_condition(condition)
    pol = Policy.objects.create(
        permission=permission,
        effect=effect,
        condition=condition,
        priority=priority,
        description=description,
    )
    audit.record(actor_id, "policy.created", entity="policy", entity_id=str(pol.id))
    cache.bump_role_version()
    return pol


def update_policy(tenant, policy_id, *, actor_id, changes: dict) -> Policy:
    """Apply only the provided fields (permission/effect/condition/priority/desc/is_active)."""
    pol = get_policy(policy_id)
    if "permission" in changes:
        _assert_policy_permission(tenant, changes["permission"])
        pol.permission = changes["permission"]
    if "effect" in changes:
        pol.effect = _coerce_effect(changes["effect"])
    if "condition" in changes:
        policy.validate_condition(changes["condition"])
        pol.condition = changes["condition"]
    if "priority" in changes:
        pol.priority = changes["priority"]
    if "description" in changes:
        pol.description = changes["description"]
    if "is_active" in changes:
        pol.is_active = changes["is_active"]
    pol.save()
    audit.record(actor_id, "policy.updated", entity="policy", entity_id=str(pol.id))
    cache.bump_role_version()
    return pol


def delete_policy(policy_id, *, actor_id) -> None:
    pol = get_policy(policy_id)
    pol.delete()
    audit.record(actor_id, "policy.deleted", entity="policy", entity_id=str(policy_id))
    cache.bump_role_version()


def evaluate_policy(tenant, *, permission, subject: dict, resource: dict, context: dict) -> dict:
    """ABAC-only dry run over a supplied subject/resource/context (ignores RBAC)."""
    env = {"subject": subject, "resource": resource, "context": context}
    allowed, decided_by, reason = _abac_decision(active_policy_dicts(), permission, env)
    return {"allowed": allowed, "decided_by": decided_by, "reason": reason}


def set_user_attribute(user_id, key, value, *, actor_id) -> None:
    """Upsert a single subject attribute for a user."""
    UserAttribute.objects.update_or_create(user_id=user_id, key=key, defaults={"value": value})
    audit.record(
        actor_id, "user.attribute_set", entity="user_attribute", entity_id=f"{user_id}:{key}"
    )
    cache.bump_role_version()


def remove_user_attribute(user_id, key, *, actor_id) -> None:
    UserAttribute.objects.filter(user_id=user_id, key=key).delete()
    audit.record(
        actor_id, "user.attribute_removed", entity="user_attribute", entity_id=f"{user_id}:{key}"
    )
    cache.bump_role_version()


def replace_user_attributes(user_id, attributes: dict, *, actor_id) -> dict:
    """Replace a user's full attribute map (drop keys not present, upsert the rest)."""
    with transaction.atomic():
        UserAttribute.objects.filter(user_id=user_id).exclude(key__in=attributes.keys()).delete()
        for key, value in attributes.items():
            UserAttribute.objects.update_or_create(
                user_id=user_id, key=key, defaults={"value": value}
            )
    audit.record(actor_id, "user.attributes_set", entity="user", entity_id=str(user_id))
    cache.bump_role_version()
    return subject_attrs(user_id)


CORE_MENU: list[dict] = [
    {"label": "Home", "route": "/", "permission": None},
    {"label": "Users", "route": "/users", "permission": "core.user.read"},
    {"label": "Roles", "route": "/roles", "permission": "core.role.read"},
    {"label": "Org tree", "route": "/org-tree", "permission": "core.org.read"},
    {"label": "Policies", "route": "/policies", "permission": "core.policy.manage"},
    {"label": "Workflows", "route": "/workflows", "permission": "core.workflow.manage"},
    {"label": "API keys", "route": "/apikeys", "permission": "core.apikey.manage"},
    {"label": "Audit log", "route": "/audit-log", "permission": "core.audit.read"},
    {"label": "Notifications", "route": "/notifications", "permission": "core.notification.manage"},
    {"label": "Document templates", "route": "/document-templates", "permission": "core.settings.read"},
    {"label": "Reports", "route": "/reports", "permission": "core.settings.read"},
    {"label": "Settings", "route": "/settings", "permission": "core.settings.read"},
]


def menu_for(tenant, perms: set[str]) -> list[dict]:
    """Core menu items, then enabled modules' manifest items, each filtered by permission."""
    items: list[dict] = []
    for item in CORE_MENU:
        needed = item.get("permission")
        if needed is None or has_permission(perms, needed):
            items.append({"module": "core", "label": item["label"], "route": item["route"]})
    for module_id in sorted(state.enabled_module_ids(tenant)):
        manifest = registry.manifest(module_id)
        for item in manifest.menu if manifest else []:
            needed = item.get("permission")
            if needed is None or has_permission(perms, needed):
                items.append({"module": module_id, "label": item["label"], "route": item["route"]})
    return items


def assignable_permissions(tenant) -> set[str]:
    """Core permissions plus those of modules currently enabled for the tenant."""
    enabled = state.enabled_module_ids(tenant)
    return set(
        Permission.objects.filter(Q(module__isnull=True) | Q(module_id__in=enabled)).values_list(
            "code", flat=True
        )
    )


def role_permissions(role) -> list[str]:
    return sorted(role.permissions.values_list("permission", flat=True))


def permission_groups(tenant) -> list[dict]:
    """Assignable permissions grouped by module ("core" for core permissions)."""
    enabled = state.enabled_module_ids(tenant)
    rows = Permission.objects.filter(Q(module__isnull=True) | Q(module_id__in=enabled)).order_by(
        "code"
    )
    groups: dict[str, list[dict]] = {}
    for p in rows:
        groups.setdefault(p.module_id or "core", []).append(
            {"code": p.code, "description": p.description}
        )
    return [{"module": m, "permissions": perms} for m, perms in sorted(groups.items())]


def get_role(role_id) -> Role:
    role = Role.objects.filter(id=role_id).first()
    if role is None:
        raise DomainError("role not found", 404)
    return role


def list_roles() -> list[Role]:
    return list(Role.objects.order_by("name"))


def user_role_names(user_id) -> list[str]:
    return sorted(UserRole.objects.filter(user_id=user_id).values_list("role__name", flat=True))


def _assert_assignable(tenant, perms) -> None:
    """Permissions must be real + enabled for the tenant, and never the reserved `*`."""
    if "*" in perms:
        raise RoleError("'*' is reserved for the system owner role")
    unknown = set(perms) - assignable_permissions(tenant)
    if unknown:
        raise RoleError(f"unknown or disabled permissions: {sorted(unknown)}")


def _assert_grantable(perms, actor_perms) -> None:
    """Nobody grants a permission they don't hold (``actor_perms`` None or ``*`` = unrestricted)."""
    if actor_perms is None or "*" in actor_perms:
        return
    ungrantable = sorted(p for p in perms if not has_permission(actor_perms, p))
    if ungrantable:
        raise RoleError(f"cannot grant permissions you do not hold: {ungrantable}")


def _snapshot(role: Role) -> dict:
    return {
        "name": role.name,
        "description": role.description,
        "is_system": role.is_system,
        "parent": role.parent.name if role.parent else None,
        "permissions": role_permissions(role),
    }


def _announce(actor_id, action: str, role_name: str, before, after) -> None:
    audit.record(actor_id, action, entity="role", entity_id=role_name, before=before, after=after)
    events.publish("core.role.changed", {"role": role_name}, producer="core")
    cache.bump_role_version()


def _resolve_parent(name):
    if name is None:
        return None
    parent = Role.objects.filter(name=name).first()
    if parent is None:
        raise RoleError(f"unknown parent role {name!r}")
    return parent


def create_role(tenant, name: str, permissions, description: str = "", actor_perms=None) -> Role:
    """Create a tenant role; rejects `*`/unknown perms, escalation, and duplicate names."""
    perms = list(permissions)
    _assert_assignable(tenant, perms)
    _assert_grantable(perms, actor_perms)
    if Role.objects.filter(name=name).exists():
        raise RoleError(f"role {name!r} already exists")
    role = Role.objects.create(name=name, description=description, is_system=False)
    RolePermission.objects.bulk_create([RolePermission(role=role, permission=p) for p in perms])
    events.publish("core.role.changed", {"role": name}, producer="core")
    cache.bump_role_version()
    return role


def update_role(tenant, role_id, *, actor_id, actor_perms, changes: dict) -> Role:
    """Apply only the provided fields (name/description/permissions/parent) with guards."""
    role = get_role(role_id)
    before = _snapshot(role)
    if role.is_system and set(changes) - {"description"}:
        raise RoleError("a system role allows only a description change")
    if "name" in changes:
        if Role.objects.filter(name=changes["name"]).exclude(id=role.id).exists():
            raise RoleError(f"role {changes['name']!r} already exists")
        role.name = changes["name"]
    if "description" in changes:
        role.description = changes["description"]
    if "parent" in changes:
        new_parent = _resolve_parent(changes["parent"])
        if would_cycle(role, new_parent):
            raise RoleError("parent would create an inheritance cycle")
        if new_parent is not None:
            # inheriting a parent grants its permissions, so the actor must hold them
            _assert_grantable(effective_codes(new_parent), actor_perms)
        role.parent = new_parent
    role.save()
    if "permissions" in changes:
        _assert_assignable(tenant, changes["permissions"])
        _assert_grantable(changes["permissions"], actor_perms)
        role.permissions.all().delete()
        RolePermission.objects.bulk_create(
            [RolePermission(role=role, permission=p) for p in changes["permissions"]]
        )
    _announce(actor_id, "role.updated", role.name, before, _snapshot(role))
    return role


def delete_role(role_id, *, force: bool, actor_id) -> None:
    """Delete a non-system role; refuse if still assigned unless ``force``."""
    role = get_role(role_id)
    if role.is_system:
        raise DomainError("a system role cannot be deleted", 409)
    if UserRole.objects.filter(role=role).exists() and not force:
        raise DomainError("role is assigned; pass ?force=true to delete", 409)
    before = _snapshot(role)
    name = role.name
    role.delete()  # cascades RolePermission + UserRole
    _announce(actor_id, "role.deleted", name, before, None)


def clone_role(tenant, role_id, new_name: str, *, actor_id, actor_perms) -> Role:
    """Duplicate a role's own permissions + parent under a new name, grant-guarded."""
    src = get_role(role_id)
    own = list(src.permissions.values_list("permission", flat=True))
    _assert_assignable(tenant, own)
    _assert_grantable(effective_codes(src), actor_perms)  # includes inherited, to block escalation
    if Role.objects.filter(name=new_name).exists():
        raise RoleError(f"role {new_name!r} already exists")
    clone = Role.objects.create(
        name=new_name, description=src.description, is_system=False, parent=src.parent
    )
    RolePermission.objects.bulk_create([RolePermission(role=clone, permission=p) for p in own])
    _announce(actor_id, "role.cloned", new_name, None, _snapshot(clone))
    return clone


def ensure_roles_exist(role_names) -> None:
    """Raise RoleError if any named role is missing (read-only; no writes)."""
    names = list(role_names)
    existing = set(Role.objects.filter(name__in=names).values_list("name", flat=True))
    missing = set(names) - existing
    if missing:
        raise RoleError(f"unknown roles: {sorted(missing)}")


def _assert_can_assign(role_names, actor_perms) -> None:
    """You can only assign a role whose effective permissions you already hold."""
    if actor_perms is None or "*" in actor_perms:
        return
    for role in Role.objects.filter(name__in=role_names):
        if any(not has_permission(actor_perms, c) for c in effective_codes(role)):
            raise RoleError(f"cannot assign role {role.name!r}: it grants permissions you lack")


def _owner_lost(user_id, new_role_names) -> bool:
    """True if this change strips the last remaining holder of the ``owner`` role."""
    has_owner = UserRole.objects.filter(user_id=user_id, role__name="owner").exists()
    if not has_owner or "owner" in new_role_names:
        return False
    return not UserRole.objects.filter(role__name="owner").exclude(user_id=user_id).exists()


def would_orphan_owner(user_id) -> bool:
    """True if removing this user entirely would leave the tenant with no owner."""
    return _owner_lost(user_id, set())


def _announce_user(actor_id, action: str, user_id) -> None:
    audit.record(actor_id, action, entity="user", entity_id=str(user_id))
    events.publish("core.role.changed", {"user": str(user_id)}, producer="core")
    cache.bump_role_version()


def set_user_roles(user_id, role_names, *, actor_id=None, actor_perms=None) -> None:
    """Replace the user's role set, with assign-escalation and last-owner guards."""
    names = list(role_names)
    roles = list(Role.objects.filter(name__in=names))
    missing = set(names) - {r.name for r in roles}
    if missing:
        raise RoleError(f"unknown roles: {sorted(missing)}")
    _assert_can_assign(names, actor_perms)
    if _owner_lost(user_id, names):
        raise DomainError("cannot remove the last owner", 409)
    UserRole.objects.filter(user_id=user_id).delete()
    UserRole.objects.bulk_create([UserRole(user_id=user_id, role=r) for r in roles])
    _announce_user(actor_id, "user.roles_set", user_id)


def add_user_role(user_id, role_name, *, actor_id=None, actor_perms=None) -> None:
    """Grant one role to a user (assign-escalation guarded)."""
    role = Role.objects.filter(name=role_name).first()
    if role is None:
        raise RoleError(f"unknown role {role_name!r}")
    _assert_can_assign([role_name], actor_perms)
    UserRole.objects.get_or_create(user_id=user_id, role=role)
    _announce_user(actor_id, "user.role_added", user_id)


def remove_user_role(user_id, role_name, *, actor_id=None) -> None:
    """Remove one role from a user (last-owner guarded)."""
    role = Role.objects.filter(name=role_name).first()
    if role is None:
        raise RoleError(f"unknown role {role_name!r}")
    current = set(UserRole.objects.filter(user_id=user_id).values_list("role__name", flat=True))
    if _owner_lost(user_id, current - {role_name}):
        raise DomainError("cannot remove the last owner", 409)
    UserRole.objects.filter(user_id=user_id, role=role).delete()
    _announce_user(actor_id, "user.role_removed", user_id)


# --- API keys (F13 item 6): tenant service credentials ----------------------


class ApiKeyError(DomainError):
    """An invalid API-key operation (maps to HTTP 422)."""

    def __init__(self, message: str) -> None:
        super().__init__(message, 422)


def _hash_secret(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def create_api_key(
    tenant,
    name,
    permissions,
    *,
    creator_id,
    creator_perms,
    expires_at=None,
    on_behalf_of_user=None,
    tool_allowlist=(),
    scope="read",
) -> tuple[ApiKey, str]:
    """Issue a key (permissions real/enabled and ⊆ creator's); returns (key, one-time secret)."""
    perms = list(permissions)
    if scope not in ("read", "write"):
        raise ApiKeyError(f"scope must be 'read' or 'write', not {scope!r}")
    try:
        _assert_assignable(tenant, perms)  # reject '*'/unknown/disabled (F13 deferral)
        _assert_grantable(perms, creator_perms)
    except RoleError as exc:
        raise ApiKeyError(str(exc)) from exc
    prefix = secrets.token_hex(8)
    while ApiKey.objects.filter(prefix=prefix).exists():  # rare collision
        prefix = secrets.token_hex(8)
    secret = secrets.token_urlsafe(32)
    key = ApiKey.objects.create(
        name=name,
        prefix=prefix,
        secret_hash=_hash_secret(secret),
        permissions=perms,
        created_by=creator_id,
        expires_at=expires_at,
        on_behalf_of_user=on_behalf_of_user,
        tool_allowlist=list(tool_allowlist),
        scope=scope,
    )
    audit.record(creator_id, "apikey.created", entity="apikey", entity_id=str(key.id))
    return key, f"{prefix}.{secret}"


def authenticate_api_key(raw: str) -> ApiKey | None:
    """Resolve a ``<prefix>.<secret>`` credential; None if invalid/revoked/expired."""
    if not raw or "." not in raw:
        return None
    prefix, secret = raw.split(".", 1)
    key = ApiKey.objects.filter(prefix=prefix).first()
    if key is None:
        return None
    if not hmac.compare_digest(key.secret_hash, _hash_secret(secret)):
        return None
    if key.revoked_at is not None:
        return None
    if key.expires_at is not None and key.expires_at <= timezone.now():
        return None
    key.last_used_at = timezone.now()
    key.save(update_fields=["last_used_at"])
    return key


def list_api_keys() -> list[ApiKey]:
    return list(ApiKey.objects.order_by("-created_at"))


def revoke_api_key(key_id, *, actor_id) -> None:
    key = ApiKey.objects.filter(id=key_id).first()
    if key is None:
        raise DomainError("api key not found", 404)
    if key.revoked_at is None:
        key.revoked_at = timezone.now()
        key.save(update_fields=["revoked_at"])
    audit.record(actor_id, "apikey.revoked", entity="apikey", entity_id=str(key_id))
