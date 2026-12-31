from __future__ import annotations

import logging
from uuid import UUID

from django.db import transaction
from django.utils.dateparse import parse_datetime
from ninja import Router
from ninja.errors import HttpError
from ninja.responses import Status

from easybiz.core.api.refs import label_users
from easybiz.core.api.security import authenticated, perm
from easybiz.core.api.types import (
    PartyBankAccountIn,
    PartyBankAccountOut,
    PartyIn,
    PartyOut,
    PartyPatch,
    ItemIn,
    ItemOut,
    ItemPatch,
    ApiKeyCreatedOut,
    ApiKeyIn,
    ApiKeyOut,
    AttributesIn,
    AttributesOut,
    AuditOut,
    ContextOut,
    EvaluateIn,
    EvaluateOut,
    HomeOut,
    InviteOut,
    ModuleOut,
    OrgMembersIn,
    OrgUnitIn,
    OrgUnitOut,
    OrgUnitPatch,
    PermissionGroupOut,
    PolicyIn,
    PolicyOut,
    PolicyPatch,
    Ref,
    RoleCloneIn,
    RoleDetailOut,
    RoleIn,
    RoleOut,
    RoleUpdateIn,
    SettingsIn,
    SettingsNamespaceOut,
    SettingsOut,
    TenantSummary,
    UserCreatedOut,
    UserIn,
    UserOut,
    UserRolesIn,
)
from easybiz.core.audit import service as audit
from easybiz.core.audit.models import AuditLog
from easybiz.core.catalog.models import TenantModule
from easybiz.core.events import service as events
from easybiz.core.iam import service as iam
from easybiz.core.iam.models import UserRole
from easybiz.core.notifications import service as notifications
from easybiz.core.kernel import lifecycle, state
from easybiz.core.kernel.registry import registry
from easybiz.core.org import service as org
from easybiz.core.org.models import OrgUnitMember
from easybiz.core.settings import service as settings
from easybiz.core.users import invites
from easybiz.core.users import service as users
from easybiz.core.users.models import Membership, User

router = Router()
logger = logging.getLogger(__name__)


@router.get("/context", auth=authenticated, response=ContextOut)
def context(request):
    """Tenant bootstrap for any signed-in user: the tenant and its enabled modules."""
    tenant = request.tenant
    return ContextOut(
        tenant=TenantSummary(slug=tenant.slug, name=tenant.name),
        enabled_modules=sorted(state.enabled_module_ids(tenant)),
    )


def _audit_view(r: AuditLog) -> AuditOut:
    return AuditOut(
        at=r.at.isoformat(),
        actor_id=str(r.actor_id) if r.actor_id else None,
        action=r.action,
        entity=r.entity,
        entity_id=r.entity_id,
    )


@router.get("/home", auth=authenticated, response=HomeOut)
def home(request):
    """Company counts + recent activity for the dashboard, each field gated by caller perms."""
    perms = iam.permissions_for(request.auth.id)
    users_count = None
    if iam.has_permission(perms, "core.user.read"):
        users_count = Membership.objects.filter(tenant=request.tenant, is_active=True).count()
    apikeys_count = None
    if iam.has_permission(perms, "core.apikey.manage"):
        apikeys_count = len(iam.list_api_keys())
    recent_activity = []
    if iam.has_permission(perms, "core.audit.read"):
        recent_activity = [_audit_view(r) for r in AuditLog.objects.order_by("-at")[:6]]
    return HomeOut(
        users_count=users_count,
        modules_enabled=len(state.enabled_module_ids(request.tenant)),
        modules_total=len(registry.module_ids()),
        apikeys_count=apikeys_count,
        recent_activity=recent_activity,
    )


def _module_view(tenant, module_id: str) -> ModuleOut:
    manifest = registry.manifest(module_id)
    enabled = state.enabled_module_ids(tenant)
    has_row = TenantModule.objects.filter(tenant=tenant, module_id=module_id).exists()
    if module_id in enabled:
        status = "enabled"
    elif has_row:
        status = "disabled"
    else:
        status = "available"
    requires = [dep for dep, _ in manifest.requires] if manifest else []
    optional = [dep for dep, _ in manifest.optional] if manifest else []
    if status == "enabled":
        blocked_by = [d for d in registry.dependents_of(module_id) if d in enabled]
    else:
        blocked_by = [d for d in requires if d not in enabled]
    return ModuleOut(
        id=module_id,
        name=manifest.name if manifest else module_id,
        version=manifest.version if manifest else "",
        status=status,
        requires=requires,
        optional=optional,
        blocked_by=blocked_by,
    )


@router.get("/modules", auth=perm("core.module.read"), response=list[ModuleOut])
def list_modules(request):
    """Every installed module with its per-tenant status and dependency blockers."""
    return [_module_view(request.tenant, mid) for mid in sorted(registry.module_ids())]


@router.post("/modules/{module_id}/enable", auth=perm("core.module.manage"), response=ModuleOut)
def enable(request, module_id: str):
    try:
        lifecycle.enable_module(request.tenant, module_id, actor_id=request.auth.id)
    except lifecycle.LifecycleError as exc:
        raise HttpError(409, str(exc)) from exc
    return _module_view(request.tenant, module_id)


@router.post("/modules/{module_id}/disable", auth=perm("core.module.manage"), response=ModuleOut)
def disable(request, module_id: str):
    try:
        lifecycle.disable_module(request.tenant, module_id, actor_id=request.auth.id)
    except lifecycle.LifecycleError as exc:
        raise HttpError(409, str(exc)) from exc
    return _module_view(request.tenant, module_id)


@router.delete("/modules/{module_id}/data", auth=perm("core.module.manage"), response=ModuleOut)
def remove_data(request, module_id: str, confirm: bool = False):
    if not confirm:
        raise HttpError(400, "pass ?confirm=true to remove module data")
    try:
        lifecycle.remove_module_data(request.tenant, module_id, actor_id=request.auth.id)
    except lifecycle.LifecycleError as exc:
        raise HttpError(409, str(exc)) from exc
    return _module_view(request.tenant, module_id)


def _role_view(role) -> RoleOut:
    return RoleOut(
        id=str(role.id),
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        permissions=iam.role_permissions(role),
    )


@router.get("/roles", auth=perm("core.role.read"), response=list[RoleOut])
def list_roles(request):
    return [_role_view(r) for r in iam.list_roles()]


@router.get("/permissions", auth=perm("core.role.read"), response=list[PermissionGroupOut])
def list_permissions(request):
    """Assignable permissions for this tenant, grouped by module."""
    return iam.permission_groups(request.tenant)


@router.get("/roles/{role_id}", auth=perm("core.role.read"), response=RoleDetailOut)
def get_role(request, role_id: UUID):
    """One role with its parent and effective (own + inherited) permissions."""
    role = iam.get_role(role_id)
    return RoleDetailOut(
        id=str(role.id),
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        parent=role.parent.name if role.parent else None,
        permissions=iam.role_permissions(role),
        effective_permissions=sorted(iam.effective_codes(role)),
    )


@router.post("/roles", auth=perm("core.role.manage"), response={201: RoleOut})
def create_role(request, data: RoleIn):
    role = iam.create_role(
        request.tenant,
        data.name,
        data.permissions,
        data.description,
        actor_perms=iam.permissions_for(request.auth.id),
    )
    audit.record(request.auth.id, "role.created", entity="role", entity_id=str(role.id))
    return Status(201, _role_view(role))


@router.patch("/roles/{role_id}", auth=perm("core.role.manage"), response=RoleOut)
def update_role(request, role_id: str, data: RoleUpdateIn):
    """Change name/description/permissions/parent (system roles: description only)."""
    role = iam.update_role(
        request.tenant,
        role_id,
        actor_id=request.auth.id,
        actor_perms=iam.permissions_for(request.auth.id),
        changes=data.model_dump(exclude_unset=True),
    )
    return _role_view(role)


@router.delete("/roles/{role_id}", auth=perm("core.role.manage"), response={204: None})
def delete_role(request, role_id: str, force: bool = False):
    """Delete a non-system role; needs ?force=true if still assigned."""
    iam.delete_role(role_id, force=force, actor_id=request.auth.id)
    return Status(204, None)


@router.post("/roles/{role_id}/clone", auth=perm("core.role.manage"), response={201: RoleOut})
def clone_role(request, role_id: str, data: RoleCloneIn):
    """Duplicate a role's permissions and parent under a new name."""
    role = iam.clone_role(
        request.tenant,
        role_id,
        data.name,
        actor_id=request.auth.id,
        actor_perms=iam.permissions_for(request.auth.id),
    )
    return Status(201, _role_view(role))


def _policy_view(pol) -> PolicyOut:
    return PolicyOut(
        id=str(pol.id),
        permission=pol.permission,
        effect=pol.effect,
        condition=pol.condition,
        priority=pol.priority,
        description=pol.description,
        is_active=pol.is_active,
    )


@router.get("/policies", auth=perm("core.policy.manage"), response=list[PolicyOut])
def list_policies(request):
    """Every ABAC policy for this tenant, highest priority first."""
    return [_policy_view(p) for p in iam.list_policies()]


@router.post("/policies", auth=perm("core.policy.manage"), response={201: PolicyOut})
def create_policy(request, data: PolicyIn):
    pol = iam.create_policy(
        request.tenant,
        permission=data.permission,
        effect=data.effect,
        condition=data.condition,
        priority=data.priority,
        description=data.description,
        actor_id=request.auth.id,
    )
    return Status(201, _policy_view(pol))


@router.post("/policies/evaluate", auth=perm("core.policy.manage"), response=EvaluateOut)
def evaluate_policy(request, data: EvaluateIn):
    """Dry-run the ABAC layer against a sample subject/resource/context."""
    return iam.evaluate_policy(
        request.tenant,
        permission=data.permission,
        subject=data.subject,
        resource=data.resource,
        context=data.context,
    )


@router.get("/policies/{policy_id}", auth=perm("core.policy.manage"), response=PolicyOut)
def get_policy(request, policy_id: str):
    return _policy_view(iam.get_policy(policy_id))


@router.patch("/policies/{policy_id}", auth=perm("core.policy.manage"), response=PolicyOut)
def update_policy(request, policy_id: str, data: PolicyPatch):
    pol = iam.update_policy(
        request.tenant,
        policy_id,
        actor_id=request.auth.id,
        changes=data.model_dump(exclude_unset=True),
    )
    return _policy_view(pol)


@router.delete("/policies/{policy_id}", auth=perm("core.policy.manage"), response={204: None})
def delete_policy(request, policy_id: str):
    iam.delete_policy(policy_id, actor_id=request.auth.id)
    return Status(204, None)


def _user_view(user) -> UserOut:
    return UserOut(id=str(user.id), email=user.email, roles=iam.user_role_names(user.id))


@router.get("/users", auth=perm("core.user.read"), response=list[UserOut])
def list_users(request):
    members = Membership.objects.filter(tenant=request.tenant, is_active=True).select_related(
        "user"
    )
    return [_user_view(m.user) for m in members]


@router.post("/users", auth=perm("core.user.manage"), response={201: UserCreatedOut})
def create_user(request, data: UserIn):
    """Add a user to the tenant; a new account with no password is created invited."""
    invite_out = None
    try:
        with transaction.atomic():
            iam.ensure_roles_exist(data.roles)  # validate before any write
            user = users.create_user(
                data.email, request.tenant, password=data.password, name=data.name, invite=True
            )
            iam.set_user_roles(
                user.id,
                data.roles,
                actor_id=request.auth.id,
                actor_perms=iam.permissions_for(request.auth.id),
            )
            # Mint an invite when the user has no way in yet and no password was supplied.
            # Never for a user who already has a usable password (that would be a reset vector).
            if not data.password and not user.has_usable_password():
                raw, row = invites.mint_invite(user)
                primary = next((d for d in request.tenant.domains.all() if d.is_primary), None)
                invite_out = InviteOut(
                    url=invites.invite_url(raw, primary.domain),
                    expires_at=row.expires_at.isoformat(),
                )
    except (users.WeakPassword, iam.RoleError) as exc:
        raise HttpError(422, str(exc)) from exc
    audit.record(request.auth.id, "user.added", entity="user", entity_id=str(user.id))
    if invite_out is not None:
        try:
            notifications.send_tenant(
                user.email, "core.invite", {"url": invite_out.url, "target": request.tenant.name}
            )
        except Exception:
            logger.exception("invite email failed for %s", user.email)
    return Status(201, UserCreatedOut(user=_user_view(user), invite=invite_out))


@router.delete("/users/{user_id}", auth=perm("core.user.manage"), response={204: None})
def delete_user(request, user_id: str):
    if str(request.auth.id) == user_id:
        raise HttpError(409, "you cannot remove yourself")
    membership = Membership.objects.filter(tenant=request.tenant, user_id=user_id).first()
    if membership is None:
        raise HttpError(404, "user is not a member of this tenant")
    if iam.would_orphan_owner(user_id):
        raise HttpError(409, "cannot remove the last owner")
    UserRole.objects.filter(user_id=user_id).delete()
    membership.delete()
    events.publish("core.membership.removed", {"user_id": user_id})
    audit.record(request.auth.id, "user.removed", entity="user", entity_id=user_id)
    return Status(204, None)


def _user_out(user_id: UUID) -> UserOut:
    user = User.objects.filter(id=user_id).first()
    if user is None:
        raise HttpError(404, "user not found")
    return _user_view(user)


@router.put("/users/{user_id}/roles", auth=perm("core.user.manage"), response=UserOut)
def set_user_roles(request, user_id: UUID, data: UserRolesIn):
    """Replace a user's role set."""
    iam.set_user_roles(
        user_id,
        data.roles,
        actor_id=request.auth.id,
        actor_perms=iam.permissions_for(request.auth.id),
    )
    return _user_out(user_id)


@router.post("/users/{user_id}/roles/{name}", auth=perm("core.user.manage"), response=UserOut)
def add_user_role(request, user_id: UUID, name: str):
    """Grant one role to a user."""
    iam.add_user_role(
        user_id, name, actor_id=request.auth.id, actor_perms=iam.permissions_for(request.auth.id)
    )
    return _user_out(user_id)


@router.delete("/users/{user_id}/roles/{name}", auth=perm("core.user.manage"), response=UserOut)
def remove_user_role(request, user_id: UUID, name: str):
    """Remove one role from a user."""
    iam.remove_user_role(user_id, name, actor_id=request.auth.id)
    return _user_out(user_id)


@router.get("/users/{user_id}/attributes", auth=perm("core.policy.manage"), response=AttributesOut)
def get_user_attributes(request, user_id: str):
    """A user's ABAC subject attributes (e.g. ``approval_limit``)."""
    return AttributesOut(attributes=iam.user_attributes(user_id))


@router.put("/users/{user_id}/attributes", auth=perm("core.policy.manage"), response=AttributesOut)
def put_user_attributes(request, user_id: str, data: AttributesIn):
    """Replace a user's full attribute map."""
    attrs = iam.replace_user_attributes(user_id, data.attributes, actor_id=request.auth.id)
    return AttributesOut(attributes=attrs)


def _apikey_view(key) -> ApiKeyOut:
    return ApiKeyOut(
        id=str(key.id),
        name=key.name,
        prefix=key.prefix,
        permissions=key.permissions,
        created_at=key.created_at.isoformat(),
        expires_at=key.expires_at.isoformat() if key.expires_at else None,
        last_used_at=key.last_used_at.isoformat() if key.last_used_at else None,
        revoked_at=key.revoked_at.isoformat() if key.revoked_at else None,
        on_behalf_of_user=str(key.on_behalf_of_user) if key.on_behalf_of_user else None,
        tool_allowlist=key.tool_allowlist,
        scope=key.scope,
    )


@router.get("/apikeys", auth=perm("core.apikey.manage"), response=list[ApiKeyOut])
def list_apikeys(request):
    """Every API key for this tenant (never includes a secret)."""
    return [_apikey_view(k) for k in iam.list_api_keys()]


@router.post("/apikeys", auth=perm("core.apikey.manage"), response={201: ApiKeyCreatedOut})
def create_apikey(request, data: ApiKeyIn):
    """Issue a key; the plaintext secret is returned only here, once."""
    expires = None
    if data.expires_at:
        expires = parse_datetime(data.expires_at)
        if expires is None:
            raise iam.ApiKeyError("invalid expires_at (use an ISO 8601 datetime)")
    key, secret = iam.create_api_key(
        request.tenant,
        data.name,
        data.permissions,
        creator_id=request.auth.id,
        creator_perms=iam.permissions_for(request.auth.id),
        expires_at=expires,
        on_behalf_of_user=data.on_behalf_of_user,
        tool_allowlist=data.tool_allowlist,
        scope=data.scope,
    )
    return Status(201, ApiKeyCreatedOut(**_apikey_view(key).model_dump(), secret=secret))


@router.delete("/apikeys/{key_id}", auth=perm("core.apikey.manage"), response={204: None})
def revoke_apikey(request, key_id: str):
    """Revoke an API key (idempotent)."""
    iam.revoke_api_key(key_id, actor_id=request.auth.id)
    return Status(204, None)


@router.get("/audit", auth=perm("core.audit.read"), response=list[AuditOut])
def list_audit(request, limit: int = 50):
    """The tenant audit log, newest first (limit capped at 200)."""
    rows = AuditLog.objects.order_by("-at")[: max(0, min(limit, 200))]
    return [_audit_view(r) for r in rows]


def _settings_view(namespace: str, result: dict) -> SettingsOut:
    return SettingsOut(namespace=namespace, fields=result["schema"], values=result["values"])


@router.get("/settings", auth=perm("core.settings.read"), response=list[SettingsNamespaceOut])
def list_settings_namespaces(request):
    """The settings namespaces available to this tenant (core + enabled modules with settings)."""
    return settings.list_namespaces()


@router.get("/settings/{namespace}", auth=perm("core.settings.read"), response=SettingsOut)
def get_settings(request, namespace: str, org_unit: UUID | None = None):
    """A namespace's schema plus its effective values (defaults merged with overrides), for
    ``org_unit`` when given (its override chain) or the tenant otherwise."""
    if org_unit is not None:
        org.get_unit(org_unit)  # 404 if not a real tenant unit
    return _settings_view(namespace, settings.get_settings(namespace, org_unit))


@router.put("/settings/{namespace}", auth=perm("core.settings.manage"), response=SettingsOut)
def put_settings(request, namespace: str, data: SettingsIn, org_unit: UUID | None = None):
    """Validate and persist overrides for a namespace (at ``org_unit`` scope when given, else
    tenant); returns the merged result."""
    if org_unit is not None:
        org.get_unit(org_unit)  # 404 if not a real tenant unit
    settings.put_settings(namespace, data.values, request.auth.id, org_unit)
    return _settings_view(namespace, settings.get_settings(namespace, org_unit))


def _members_by_unit() -> dict:
    members_by_unit: dict = {}
    for m in OrgUnitMember.objects.order_by("user_id"):
        members_by_unit.setdefault(m.org_unit_id, []).append(m.user_id)
    return members_by_unit


def _collect_ids(node: dict, members_by_unit: dict) -> set:
    ids = set(members_by_unit.get(node["id"], []))
    if node["manager_id"]:
        ids.add(node["manager_id"])
    for child in node["children"]:
        ids |= _collect_ids(child, members_by_unit)
    return ids


def _org_unit_view(node: dict, labels: dict[str, str], members_by_unit: dict) -> OrgUnitOut:
    manager = None
    if node["manager_id"]:
        mid = str(node["manager_id"])
        manager = Ref(id=mid, label=labels.get(mid, mid))
    members = [
        Ref(id=str(uid), label=labels.get(str(uid), str(uid)))
        for uid in members_by_unit.get(node["id"], [])
    ]
    return OrgUnitOut(
        id=str(node["id"]),
        name=node["name"],
        kind=node["kind"],
        parent_id=str(node["parent_id"]) if node["parent_id"] else None,
        manager=manager,
        member_count=node["member_count"],
        members=members,
        children=[_org_unit_view(c, labels, members_by_unit) for c in node["children"]],
    )


def _find_node(nodes: list[dict], unit_id) -> dict | None:
    for node in nodes:
        if node["id"] == unit_id:
            return node
        found = _find_node(node["children"], unit_id)
        if found is not None:
            return found
    return None


def _unit_out(unit_id) -> OrgUnitOut:
    """The OrgUnitOut for one unit (with its subtree), built from a fresh tree read."""
    node = _find_node(org.tree(), unit_id)
    if node is None:
        raise HttpError(404, "org unit not found")
    members_by_unit = _members_by_unit()
    labels = label_users(_collect_ids(node, members_by_unit))
    return _org_unit_view(node, labels, members_by_unit)


@router.get("/org-units", auth=perm("core.org.read"), response=list[OrgUnitOut])
def list_org_units(request):
    """The full org tree, roots first, each node nested with its children."""
    nodes = org.tree()
    members_by_unit = _members_by_unit()
    ids: set = set()
    for n in nodes:
        ids |= _collect_ids(n, members_by_unit)
    labels = label_users(ids)
    return [_org_unit_view(n, labels, members_by_unit) for n in nodes]


@router.post("/org-units", auth=perm("core.org.manage"), response={201: OrgUnitOut})
def create_org_unit(request, data: OrgUnitIn):
    unit = org.create_unit(data.name, parent_id=data.parent_id, kind=data.kind, actor_id=request.auth.id)
    return Status(201, _unit_out(unit.id))


@router.patch("/org-units/{unit_id}", auth=perm("core.org.manage"), response=OrgUnitOut)
def update_org_unit(request, unit_id: UUID, data: OrgUnitPatch):
    """Partial update: only the fields present in the payload are applied."""
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes:
        org.rename_unit(unit_id, changes["name"], actor_id=request.auth.id)
    if "kind" in changes:
        org.set_kind(unit_id, changes["kind"], actor_id=request.auth.id)
    if "parent_id" in changes:
        org.reparent_unit(unit_id, changes["parent_id"], actor_id=request.auth.id)
    if "manager_id" in changes:
        org.set_manager(unit_id, changes["manager_id"], actor_id=request.auth.id)
    return _unit_out(unit_id)


@router.delete("/org-units/{unit_id}", auth=perm("core.org.manage"), response={204: None})
def delete_org_unit(request, unit_id: UUID):
    org.delete_unit(unit_id, actor_id=request.auth.id)
    return Status(204, None)


@router.put("/org-units/{unit_id}/members", auth=perm("core.org.manage"), response=OrgUnitOut)
def set_org_unit_members(request, unit_id: UUID, data: OrgMembersIn):
    org.set_members(unit_id, data.user_ids, actor_id=request.auth.id)
    return _unit_out(unit_id)


@router.get("/parties", auth=perm("core.party.read"), response=list[PartyOut])
def list_parties(request, role: str | None = None):
    from easybiz.core.parties import service as parties
    return [PartyOut.of(p) for p in parties.list_parties(role)]


@router.post("/parties", auth=perm("core.party.manage"), response={201: PartyOut})
def create_party(request, data: PartyIn):
    from easybiz.core.parties import service as parties
    p = parties.create_party(data.code, data.name, is_customer=data.is_customer, is_supplier=data.is_supplier,
                             email=data.email, phone=data.phone, address=data.address, tax_status=data.tax_status,
                             tax_number=data.tax_number, currency=data.currency, actor_id=request.auth.id)
    return Status(201, PartyOut.of(p))


@router.patch("/parties/{party_id}", auth=perm("core.party.manage"), response=PartyOut)
def update_party(request, party_id: UUID, data: PartyPatch):
    from easybiz.core.parties import service as parties
    return PartyOut.of(parties.update_party(party_id, data.dict(exclude_unset=True), actor_id=request.auth.id))


@router.post("/parties/{party_id}/bank-accounts", auth=perm("core.party.manage"), response={201: PartyBankAccountOut})
def add_party_bank(request, party_id: UUID, data: PartyBankAccountIn):
    from easybiz.core.parties import service as parties
    b = parties.add_bank_account(party_id, data.title, data.bank, data.number, data.iban, actor_id=request.auth.id)
    return Status(201, PartyBankAccountOut.of(b))


@router.get("/items", auth=perm("core.item.read"), response=list[ItemOut])
def list_items(request):
    from easybiz.core.items import service as items
    return [ItemOut.of(i) for i in items.list_items()]


@router.post("/items", auth=perm("core.item.manage"), response={201: ItemOut})
def create_item(request, data: ItemIn):
    from easybiz.core.items import service as items
    i = items.create_item(data.code, data.name, unit=data.unit, hs_code=data.hs_code,
                          tax_category=data.tax_category, sale_type=data.sale_type, actor_id=request.auth.id)
    return Status(201, ItemOut.of(i))


@router.patch("/items/{item_id}", auth=perm("core.item.manage"), response=ItemOut)
def update_item(request, item_id: UUID, data: ItemPatch):
    from easybiz.core.items import service as items
    return ItemOut.of(items.update_item(item_id, data.dict(exclude_unset=True), actor_id=request.auth.id))
