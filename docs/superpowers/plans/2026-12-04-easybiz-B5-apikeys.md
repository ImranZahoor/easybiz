# B5 — Tenant admin: API keys Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the tenant-admin **API keys** screen (`Company / API keys`) — list (masked), create with a **key-shown-once** secret, and revoke.

**Architecture:** Frontend + a one-line backend nav entry. The list/create/revoke endpoints and generated hooks already exist. The create response returns the plaintext secret ONCE (`<prefix>.<secret>`); afterward only the `prefix` is ever shown.

**Tech Stack:** Django (one-line menu change) · React 18 + TS strict + TanStack Query + orval + `@easybiz/ui` + `@easybiz/api-client`.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (B5) + `frontend/design-notes/tenant-admin-and-account.md` §API keys.

## Global Constraints
- **Backend facts (verified; NO new endpoint):**
  - `GET /api/core/apikeys` → `ApiKeyOut[]` (guard `core.apikey.manage`). Never includes a secret.
  - `POST /api/core/apikeys` body `ApiKeyIn` → `201 ApiKeyCreatedOut` (guard `core.apikey.manage`).
  - `DELETE /api/core/apikeys/{keyId}` → `204` (guard `core.apikey.manage`). Idempotent; 404 if missing.
  - `ApiKeyOut {id, name, prefix, permissions: string[], created_at, expires_at: string|null, last_used_at: string|null, revoked_at: string|null, on_behalf_of_user: string|null, tool_allowlist: string[], scope}`. **`revoked_at !== null` = revoked** (no `is_revoked`). Active = `revoked_at` null (and not past `expires_at`).
  - `ApiKeyCreatedOut = ApiKeyOut & { secret: string }` — `secret` is `<prefix>.<secret>`, shown ONCE.
  - `ApiKeyIn {name: string (required), permissions?: string[]=[], expires_at?: string|null=null, on_behalf_of_user?: string|null=null, tool_allowlist?: string[]=[], scope?: "read"|"write"="read"}`. Minimal payload = `{name}`.
  - **Permissions are validated ⊆ the creator's** (`_assert_grantable`) and `*` is rejected → 422 on an over-broad request.
  - The permission **catalog** (`GET /api/core/permissions`) is guarded by **`core.role.read`** (NOT apikey.manage) → the create form's permission picker needs `core.role.read`; degrade gracefully when absent.
  - Hooks (present): `useEasybizCoreApiCoreRoutesListApikeys`, `…CreateApikey` (vars `{data: ApiKeyIn}`), `…RevokeApikey` (vars `{keyId: string}`), and `…ListPermissions` (catalog, reused from Roles).
  - Nav gate: **`core.apikey.manage`** (no `core.apikey.read`). Whole screen is manage-only at the route.
- **UI scope (my call):** expose **name** (required), a **permissions** picker (grouped checkboxes from the catalog, gated on `core.role.read`), **scope** (Read/Write, default Read), and an optional **expiry** date. Leave `on_behalf_of_user` + `tool_allowlist` OUT of the admin UI (F23b agent-key programmatic fields; sent as defaults). Note the deferral.
- House rules (MANDATORY): create = **SidePanel**; "New key" in the DataGrid `actions` slot; the shown-once secret uses the guarded-clipboard copy pattern (try/catch, select-on-focus) from `CreateTenant.tsx`/`Users.tsx`; destructive opener "Revoke…" = `variant="danger-link"`, the confirm = `variant="danger"`.
- House style: terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict; backend tests real Postgres. No co-author/emoji lines. `gh auth switch --user ImranZahoor`. Case-insensitive-FS filename rule (`apiKeyAdmin.ts` + `ApiKeys.tsx`).
- **No separate security review:** no new backend authz (FE consumes existing `core.apikey.manage`-guarded endpoints; the backend enforces ⊆-grantable + `*`-rejection → 422; menu reuses the reviewed `CORE_MENU` pattern). The final whole-branch review confirms the secret is only ever surfaced from the create response and never persisted/re-fetchable in the UI.
- Gate: backend `uv run pytest`; frontend typecheck ×3 + tests + `bun run --filter @easybiz/shell build`.

## Review Focus
- **Secret shown once, never persisted** — the plaintext `secret` appears only in the create response panel (copy), is never written to query cache that a later render re-reads, and the list never shows it; revisiting the screen can't resurface it → Task 3 test.
- **Masked key** — the list shows the `prefix` + a masked suffix (e.g. `prefix••••`), never a secret → Task 2 test.
- **Active vs revoked vs expired** — status derived from `revoked_at` (null=active) and `expires_at` (past=expired); a revoked key shows Revoked and offers no Revoke action → Task 2 test.
- **Over-broad permissions → 422** — selecting a permission the creator doesn't hold is prevented by the picker only offering catalog perms, and a backend 422 still surfaces as a toast (not a silent failure) → Task 3 test.
- **No `core.role.read` → graceful** — a user with `apikey.manage` but not `role.read` can still create a (no-permissions) key; the picker is hidden with a note instead of erroring → Task 3 test.

---

### Task 1: Core menu — "API keys" entry
**Files:** `easybiz/core/iam/service.py` — append `{"label":"API keys","route":"/apikeys","permission":"core.apikey.manage"}` to `CORE_MENU`. Test in the menu/me module (mirror the Policies-entry test).
- [ ] Failing test: a user with `core.apikey.manage` gets `{module:"core",label:"API keys",route:"/apikeys"}` from `/api/auth/me`; without it, not; Users/Roles/Policies/module entries unaffected; update the exact-content `menu_for` assertion.
- [ ] FAIL → implement → PASS (full suite). Commit "Core menu: add API keys entry (core.apikey.manage)".

---

### Task 2: API keys list + revoke
**Files:**
- Create: `frontend/apps/shell/src/routes/apikeys/apiKeyAdmin.ts` — hooks (`useApiKeys`, `useCreateApiKey`, `useRevokeApiKey`, `useInvalidateApiKeys`) + helpers: `maskKey(prefix)` (`${prefix}••••`), `keyStatus(key)` → `'active'|'revoked'|'expired'` (revoked_at→revoked; else expires_at past→expired; else active), `formatApiKeyDate(iso|null)` ("—" when null, else a readable date).
- Create: `frontend/apps/shell/src/routes/apikeys/ApiKeys.tsx` — a DataGrid: NAME, KEY (masked, mono), PERMISSIONS (count or chips; "Full" if empty? no — empty = none; show the count), SCOPE, STATUS (chip: active=ink/neutral, revoked=muted, expired=warn), CREATED, LAST USED, EXPIRES. `searchPlaceholder` by name/prefix. A **Revoke…** action per active row (`danger-link` → confirm SidePanel/Alert → `RevokeApikey`); a revoked/expired row shows no Revoke. (The **New key** button + create flow is Task 3 — leave a toolbar slot.)
- Modify: `frontend/apps/shell/src/app/routes.tsx` — `/apikeys` → `<ApiKeys/>`.
- Test: `ApiKeys.test.tsx` + `apiKeyAdmin.test.ts`.
- [ ] Failing tests: lists keys (name, masked key = prefix+mask never a secret, scope, status chip); `keyStatus`/`maskKey`/`formatApiKeyDate` cases; a revoked key shows Revoked + no Revoke action; Revoke… on an active key → confirm → `RevokeApikey({keyId})` + invalidate; a 409/404 surfaces a toast.
- [ ] FAIL → implement → PASS. Commit "Add tenant API keys list + revoke".

---

### Task 3: Create key SidePanel (permissions picker + shown-once secret)
**Files:**
- Modify: `frontend/apps/shell/src/routes/apikeys/ApiKeys.tsx` — a **New key** button (DataGrid `actions` slot) opening a create **SidePanel**: `name` Input (required); a **permissions** picker = grouped checkboxes from `useEasybizCoreApiCoreRoutesListPermissions` (gated on `hasPermission('core.role.read')`; when absent, hide the picker + a muted note "You need the view-roles permission to scope this key; it will have no permissions"); a **scope** Select (Read/Write → read/write); an optional **expiry** date Input (→ ISO or null). Save → `CreateApikey({data: {name, permissions, scope, expires_at}})` → on success replace the panel body with the **shown-once** secret (readonly Input with `created.secret` + guarded Copy + a warn "You won't see this again" Alert) and invalidate the list; a 422 (over-broad perms / bad scope) → toast, panel stays. Esc cancels; after the shown-once panel, a "Done" button closes.
- Modify: `frontend/apps/shell/src/routes/apikeys/apiKeyAdmin.ts` — add the catalog hook wrapper if useful + a `groupedPermissions` helper reused from Roles if applicable (or inline).
- Test: extend `ApiKeys.test.tsx`.
- [ ] Failing tests: New key opens the SidePanel; submitting name + picked permissions calls `CreateApikey` with `{name, permissions:[...], scope, expires_at}`; on success the **shown-once secret** renders (copyable) and the list invalidates; the secret is NOT shown anywhere after closing/reopening; a user WITHOUT `core.role.read` sees no picker (+ the note) and can still create a name-only key; a 422 surfaces a toast and keeps the panel open; the scope toggle emits read/write.
- [ ] FAIL → implement → PASS (full frontend suite). Commit "Add create-API-key SidePanel with shown-once secret".

---

## Notes for the executor
- One PR (`b5-apikeys`): BE menu line (Task 1) first, then list+revoke (Task 2), then create+shown-once (Task 3).
- The secret is shown ONCE — surface `created.secret` only in the create-success panel; never store it in state that outlives the panel, never put it in the list.
- `on_behalf_of_user` + `tool_allowlist` are NOT in the UI (agent-key programmatic fields) — defaults are sent by the backend. Note this deferral in the create form or the PR.
- Reuse the shown-once + guarded-clipboard pattern from `CreateTenant.tsx` / the Users add-invite.
- Mask = show `prefix` + a dotted suffix; the prefix is the public identifier, safe to show.
