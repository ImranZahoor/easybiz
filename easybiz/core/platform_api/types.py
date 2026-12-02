from ninja import Schema


class PlatformLoginIn(Schema):
    email: str
    password: str


class PlatformTokenOut(Schema):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class PlatformMeOut(Schema):
    id: str
    email: str


class DomainOut(Schema):
    domain: str
    is_primary: bool


class TenantModuleOut(Schema):
    module: str
    status: str
    installed_version: str = ""


class TenantOut(Schema):
    slug: str
    name: str
    schema_name: str
    is_active: bool
    created_at: str
    domains: list[DomainOut]
    modules: list[TenantModuleOut]
    member_count: int


class TenantListOut(Schema):
    count: int
    items: list[TenantOut]


class InviteOut(Schema):
    url: str
    expires_at: str


class TenantCreatedOut(Schema):
    tenant: TenantOut
    owner_invite: InviteOut | None = None


class OverviewOut(Schema):
    tenants_total: int
    tenants_active: int
    tenants_suspended: int
    platform_admins: int
    modules_installed: int


class TenantCreateIn(Schema):
    name: str
    slug: str
    domain: str
    owner_email: str
    owner_password: str | None = None
    modules: list[str] = []


class TenantRenameIn(Schema):
    name: str


class DomainIn(Schema):
    domain: str
    is_primary: bool = False


class ModulePermOut(Schema):
    code: str
    description: str = ""


class ModuleCatalogOut(Schema):
    id: str
    name: str
    code_version: str | None = None
    catalog_version: str | None = None
    state: str
    requires: list[str]
    optional: list[str]
    provides: list
    publishes: list[str]
    subscribes: list[str]
    permissions: list[ModulePermOut]
    tenants_enabled: int
    tenants_disabled: int


class ModulesOut(Schema):
    modules: list[str]


class AdminIn(Schema):
    email: str
    password: str | None = None
    name: str | None = None


class AdminOut(Schema):
    id: str
    email: str
    name: str = ""


class AdminCreatedOut(Schema):
    admin: AdminOut
    invite: InviteOut | None = None


class PlatformAuditOut(Schema):
    at: str
    actor_email: str
    action: str
    target: str
    detail: dict
