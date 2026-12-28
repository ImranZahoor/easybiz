from uuid import UUID

from ninja import Schema


class Ref(Schema):
    id: str
    label: str


class LoginIn(Schema):
    email: str
    password: str


class AcceptInviteIn(Schema):
    token: str
    password: str


class ChangePasswordIn(Schema):
    current_password: str
    new_password: str


class PasswordForgotIn(Schema):
    email: str


class PasswordResetIn(Schema):
    token: str
    new_password: str


class TokenOut(Schema):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class SessionOut(Schema):
    family: str
    user_agent: str
    ip: str | None
    created_at: str
    current: bool


class MenuItemOut(Schema):
    module: str
    label: str
    route: str


class MeOut(Schema):
    id: str
    email: str
    name: str
    roles: list[str]
    approval_limit: float | None
    permissions: list[str]
    menu: list[MenuItemOut]
    email_verified: bool


class EmailVerifyIn(Schema):
    token: str


class TenantSummary(Schema):
    slug: str
    name: str


class ContextOut(Schema):
    tenant: TenantSummary
    enabled_modules: list[str]


class ModuleOut(Schema):
    id: str
    name: str
    version: str
    status: str
    requires: list[str]
    optional: list[str]
    blocked_by: list[str]


class RoleIn(Schema):
    name: str
    description: str = ""
    permissions: list[str]


class RoleOut(Schema):
    id: str
    name: str
    description: str
    is_system: bool
    permissions: list[str]


class RoleUpdateIn(Schema):
    name: str | None = None
    description: str | None = None
    permissions: list[str] | None = None
    parent: str | None = None


class RoleCloneIn(Schema):
    name: str


class RoleDetailOut(Schema):
    id: str
    name: str
    description: str
    is_system: bool
    parent: str | None = None
    permissions: list[str]
    effective_permissions: list[str]


class PermissionItemOut(Schema):
    code: str
    description: str = ""


class PermissionGroupOut(Schema):
    module: str
    permissions: list[PermissionItemOut]


class UserIn(Schema):
    email: str
    password: str | None = None
    name: str = ""
    roles: list[str] = []


class UserOut(Schema):
    id: str
    email: str
    roles: list[str]


class InviteOut(Schema):
    url: str
    expires_at: str


class UserCreatedOut(Schema):
    user: UserOut
    invite: InviteOut | None = None


class UserRolesIn(Schema):
    roles: list[str]


class AuditOut(Schema):
    at: str
    actor_id: str | None
    action: str
    entity: str
    entity_id: str


class HomeOut(Schema):
    users_count: int | None
    modules_enabled: int
    modules_total: int
    apikeys_count: int | None
    recent_activity: list[AuditOut]


class PolicyIn(Schema):
    permission: str
    effect: str
    condition: dict
    priority: int = 0
    description: str = ""
    is_active: bool = True


class PolicyPatch(Schema):
    permission: str | None = None
    effect: str | None = None
    condition: dict | None = None
    priority: int | None = None
    description: str | None = None
    is_active: bool | None = None


class PolicyOut(Schema):
    id: str
    permission: str
    effect: str
    condition: dict
    priority: int
    description: str
    is_active: bool


class EvaluateIn(Schema):
    permission: str
    subject: dict = {}
    resource: dict = {}
    context: dict = {}


class EvaluateOut(Schema):
    allowed: bool
    decided_by: str | None
    reason: str


class AttributesIn(Schema):
    attributes: dict


class AttributesOut(Schema):
    attributes: dict


class ApiKeyIn(Schema):
    name: str
    permissions: list[str] = []
    expires_at: str | None = None
    on_behalf_of_user: str | None = None
    tool_allowlist: list[str] = []
    scope: str = "read"


class ApiKeyOut(Schema):
    id: str
    name: str
    prefix: str
    permissions: list[str]
    created_at: str
    expires_at: str | None
    last_used_at: str | None
    revoked_at: str | None
    on_behalf_of_user: str | None
    tool_allowlist: list[str]
    scope: str


class ApiKeyCreatedOut(ApiKeyOut):
    secret: str


class SettingsNamespaceOut(Schema):
    namespace: str
    label: str


class SettingsOut(Schema):
    namespace: str
    fields: dict
    values: dict


class SettingsIn(Schema):
    values: dict


class OrgUnitIn(Schema):
    name: str
    kind: str = "department"
    parent_id: UUID | None = None


class OrgUnitPatch(Schema):
    name: str | None = None
    kind: str | None = None
    parent_id: UUID | None = None
    manager_id: UUID | None = None


class OrgMembersIn(Schema):
    user_ids: list[UUID]


class OrgUnitOut(Schema):
    id: str
    name: str
    kind: str
    parent_id: str | None
    manager: Ref | None
    member_count: int
    members: list[Ref]
    children: list["OrgUnitOut"] = []


class ToolSummaryOut(Schema):
    name: str
    description: str
    tier: str


class ToolDetailOut(Schema):
    name: str
    description: str
    tier: str
    perm: str | None
    input_schema: dict | None
