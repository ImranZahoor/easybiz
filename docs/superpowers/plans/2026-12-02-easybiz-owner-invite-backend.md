# Owner invite flow — backend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Let an operator create a tenant with only the owner's **email** (no password): the owner is provisioned with an unusable password + a single-use invite token; a public **accept-invite** endpoint lets the owner set their own password. The create response surfaces the invite link shown-once (no email channel yet).

**Architecture:** `create_tenant` stops requiring `owner_password` for a new owner — it creates the owner with `set_unusable_password()` and mints a hashed, expiring, single-use `InviteToken` (modeled on `RefreshToken`). A new public `POST /api/auth/accept-invite` validates the raw token + a new password and sets it. The platform create response includes the invite (token/url/expiry) ONCE. Django-tenants: `users` is SHARED/public; the invite + user live in the public schema.

**Tech Stack:** Django 6.1 + django-ninja + django-tenants; PostgreSQL; pytest on real Postgres.

**Spec:** `docs/superpowers/specs/2026-12-02-easybiz-owner-invite-flow-design.md` (variant A — owner sets own password via invite; shown-once since no email).

## Global Constraints
- `users` is a SHARED app (public schema). `InviteToken` lives there alongside `User` + `RefreshToken`.
- Model the invite token on `RefreshToken` (`easybiz/core/users/models.py:57`): store a **hash** of the raw token (never the raw), `expires_at`, a `used_at` (single-use), FK to the user. Raw token is returned once at mint, never stored/re-derivable.
- `create_tenant`: for a NEW owner, `owner_password` is now **optional**; when absent, create the owner with `set_unusable_password()` (can't log in until the invite is accepted) + mint an invite. When a password IS given (back-compat / existing-owner), keep current behavior. An EXISTING owner (email already a user) gets no invite (they already have access).
- **Accept-invite endpoint is PUBLIC (`auth=None`)** — it's how an un-credentialed owner bootstraps; it must be rate-limited (reuse the login throttle pattern) and only ever set a password for the token's bound user. New password ≥10 chars (reuse the existing weak-password check).
- Login already rejects an unusable-password user (check_password fails → invalid credentials) — verify, don't special-case.
- Tests on real Postgres (no SQLite/mocks). House style: no module docstrings, terse docstrings, imports at top.
- **Security-review before the PR** (new public auth endpoint + credential bootstrap). Gate: `uv run pytest` green + regenerate the orval snapshot (create response + new endpoint).
- No co-author/emoji lines.

## Review Focus
- **Token is single-use + expiring** — a used or expired token is rejected by accept-invite → Task 2 test.
- **Token stored hashed** — the DB row never contains the raw token; only its hash → Task 1 test.
- **Owner can't log in until invite accepted** — a just-created invited owner's login fails; after accept, it succeeds → Task 2/3 test.
- **Accept-invite only sets the bound user's password** — the token maps to exactly one user; a valid token + new password sets that user's password and nothing else; a wrong/forged token → 400/404, no mutation → Task 2 test.
- **Create without password succeeds + returns the invite once** — `POST /tenants` with no owner_password creates the tenant + an invited owner + returns the invite token/url; a second read never re-returns it → Task 3 test.

---

### Task 1: `InviteToken` model + mint/verify helpers

**Files:**
- Modify: `easybiz/core/users/models.py` — `class InviteToken` (user FK, `token_hash` unique, `expires_at`, `used_at` nullable, `created_at`).
- Create: `easybiz/core/users/invites.py` — `mint_invite(user, ttl=...) -> tuple[str, InviteToken]` (returns the RAW token + the row; stores only the hash); `accept_invite(raw_token, new_password) -> User` (validates: exists by hash, not used, not expired; sets the password via `user.set_password` + weak-password check; marks `used_at`; returns the user). `invite_url(raw_token, domain) -> str` (the set-password URL, e.g. `https://{domain}/accept-invite?token=...` — the owner's tenant domain).
- Migration: `easybiz/core/users/migrations/` (makemigrations).
- Test: `tests/test_invites.py`.

**Interfaces:**
- Produces: `InviteToken`, `mint_invite`, `accept_invite`, `invite_url`.

- [ ] **Step 1: Write failing tests** — `mint_invite(user)` returns a raw token (non-empty, not stored) + a row whose `token_hash != raw` (hashed) and `expires_at` in the future, `used_at=None`; `accept_invite(raw, 'longenoughpw')` sets the user's password (`user.check_password('longenoughpw')` true), marks `used_at`, returns the user; a SECOND `accept_invite(raw, ...)` raises (single-use); an EXPIRED token raises; a password <10 raises the weak-password error; an unknown/garbage token raises (no mutation).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the model (+ migration) + `invites.py` (hash with the same approach `RefreshToken` uses — read it; sha256 of the raw). `accept_invite` is atomic (select the row by hash, re-check used/expiry, set password, mark used).
- [ ] **Step 4: Run → PASS** (`uv run pytest tests/test_invites.py -q` + full suite).
- [ ] **Step 5: Commit** "Add InviteToken model + mint/accept helpers".

---

### Task 2: Public accept-invite endpoint

**Files:**
- Modify: `easybiz/core/api/auth.py` (or wherever `/api/auth/*` lives) — `POST /auth/accept-invite` (`auth=None`, throttled): body `AcceptInviteIn{token, password}` → `accept_invite` → 204 (or a minimal ok). Map errors: invalid/used/expired token → 400/404 with a generic message (no user enumeration); weak password → 422.
- Modify: `easybiz/core/api/types.py` — `AcceptInviteIn{token: str, password: str}`.
- Test: `tests/test_invites.py` / `tests/test_auth_api.py`.

- [ ] **Step 1: Write failing tests** — `POST /api/auth/accept-invite` with a valid token + password → 2xx and the owner can THEN log in (`POST /auth/login`) where they couldn't before; a used token → error (generic, no enumeration); an expired token → error; a bad password → 422; the endpoint needs NO auth (public). The owner's login fails BEFORE accept (unusable password).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the endpoint (public + throttled like login) + the schema; generic error mapping.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add public accept-invite endpoint".

---

### Task 3: create_tenant — optional password, mint invite, return it once

**Files:**
- Modify: `easybiz/core/kernel/tenants.py` — the validation at `:69` and the owner-creation path: a new owner with no password → `set_unusable_password()` + mint an invite (return the raw token up to the caller); drop the "must be ≥10" error for the no-password new-owner case.
- Modify: `easybiz/core/platform_api/commands.py` + `tenants.py` + `types.py` — `create_tenant` returns a `TenantCreatedOut` (the `TenantOut` + an optional `owner_invite: InviteOut{token?, url, expires_at}` present ONLY when a new owner was invited; absent for an existing owner or a password-create). The endpoint response becomes `{201: TenantCreatedOut}`.
- Test: `tests/test_platform_tenants_write.py` / `tests/test_invites.py`.

**Interfaces:**
- Produces: `TenantCreatedOut{ tenant: TenantOut, owner_invite: InviteOut | null }`, `InviteOut{ url: str, expires_at: str }` (token embedded in the url; or expose `token` too — the operator copies the url).

- [ ] **Step 1: Write failing tests** — `POST /tenants` with NO `owner_password` + a new owner email → 201, the tenant exists, the owner user exists but **can't log in** (unusable password), and the response carries `owner_invite` (a url + future expiry). Accepting that invite (via Task 2) then lets the owner log in. `POST /tenants` with an EXISTING owner email → 201, NO `owner_invite` (they already have access). `POST /tenants` WITH an `owner_password` (back-compat) → 201, owner can log in immediately, no invite. The invite is in the CREATE response only (not re-fetchable via `GET /tenants/{slug}`).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the optional-password path + invite mint + the `TenantCreatedOut` response. Thread the raw token out of `kernel.create_tenant` to the platform command → response.
- [ ] **Step 4: Run → PASS** (+ full suite; the old password-path tests stay green).
- [ ] **Step 5: Commit** "create_tenant: optional owner password, mint invite, return it once".

---

### Task 4: Regenerate the platform OpenAPI snapshot

- [ ] **Step 1:** `bun run --filter @easybiz/api-client refresh-platform-schema` + `...refresh-schema` (the accept-invite is on the tenant API; the create response changed on the platform API — refresh BOTH snapshots). Confirm `TenantCreatedOut`/`AcceptInviteIn` appear.
- [ ] **Step 2:** `generate` both clients; typecheck the package (frontend consumers update in the FE PR).
- [ ] **Step 3: Commit** "Regenerate clients for the owner-invite flow".

---

## Notes for the executor
- Public endpoint = the one real attack surface: throttle it, generic errors (no enumeration), single-use + expiry enforced server-side, raw token never stored.
- `users` SHARED app → the migration + token live in public; the accept-invite runs public-schema (user lookup). Mirror how other public-schema operations run.
- Back-compat: keep the password-create path working (existing tests). The FE PR makes the wizard rely on the no-password path + surfaces the shown-once invite.
- This is the backend half; a stacked FE PR adds the wizard's shown-once invite panel + the tenant-side accept-invite/set-password page.
