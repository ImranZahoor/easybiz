# Notifications Slice 5 — Auth Wiring (Invite Emails + Password Reset)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make auth emails actually send. Wire the existing invite flows to email (in-tenant invites via the tenant's email config; platform-operator + first-tenant-owner invites via the platform email config), and build the missing **password forgot/reset**. Email is best-effort — a send failure never breaks user creation, and the invite URL stays in the API response as the fallback.

**Architecture:** Two send paths already exist conceptually: `send_system(address, kind, context)` (platform email, sync) for public-schema/bootstrap sends, and a new `send_tenant(address, kind, context)` (tenant email channel, sync) for in-tenant sends. Both render a notification *kind* and send synchronously (bounded SMTP timeout). Password reset adds a hash-stored, single-use, short-TTL token mirroring `InviteToken`, with no-enumeration endpoints that revoke sessions on success.

**Spec:** `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md` (Auth wiring). Builds on Slices 1–3 (merged): kinds registry, `send_system`, EmailChannel + per-tenant config, `extensions.contributors`.

**Deferred (noted):** standalone email-verification flow (`email_verified_at` + verify endpoint) — accepting an invite/reset link already proves email ownership for those users; a dedicated verify step is a small follow-up.

## Global Constraints

- Backend tests on **real PostgreSQL**; email via `override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")` + `mail.outbox` (reset with `mail.outbox = []`).
- House style: `queries.py`/`commands.py`/thin handlers; `DomainError`; terse docstrings; **minimal inline comments**; imports at top.
- **Security (this slice is auth-sensitive — security review REQUIRED before the PR):** reset tokens hash-stored (sha256), single-use, short TTL (1h), generic `DomainError` (no enumeration); `/password/forgot` **always** returns 204 whether or not the email exists; both endpoints throttled (`AnonRateThrottle`); a successful reset **revokes all refresh families** for the user; invite/reset emails are best-effort (failure logged, flow unaffected); secrets never logged.
- `User`, `InviteToken`, and the new reset token are **shared** (public-schema) models; `send_tenant` runs in tenant context, `send_system` in public.

## Review Focus

- **No user enumeration:** `/password/forgot` returns 204 identically for known/unknown/non-member emails; timing + response body identical; no email sent for unknown (Task 5 tests).
- **Reset token hardening:** hash-only storage, single-use (second use fails), expired fails, wrong token fails — all generic errors; reset sets the password and **revokes sessions** (Task 5).
- **Email is best-effort:** `POST /core/users` with email send failing (or unconfigured) still creates the user + returns the invite URL (Task 3); same for owner/operator (Task 4) — the response contract is unchanged.
- **Right send path:** in-tenant invite uses tenant email (`send_tenant`), operator/owner use platform email (`send_system`) — a tenant with no email config doesn't accidentally fall back to platform email (Task 2/3).
- **Throttling present** on forgot + reset (Task 5).

---

## Task 1: Auth notification kinds

**Files:** `easybiz/core/notifications/kinds.py`; Test `tests/test_notification_kinds.py` (extend)

**Interfaces — Produces:** register two core kinds at import:
- `core.invite` — label "Invitation"; `title_template="You've been invited to {{ target }}"`, `body_template="Set your password: {{ url }}"`; `allowed_channels/default_channels/mandatory_channels = {"email"}`.
- `core.password_reset` — label "Password reset"; `title_template="Reset your password"`, `body_template="Reset it here (expires in 1 hour): {{ url }}"`; channels `{"email"}`.

- [ ] Step 1: Failing test — `get_kind("core.invite")` and `get_kind("core.password_reset")` exist with an `email` allowed channel and render their url from context.
- [ ] Step 2: Run → FAIL. `uv run pytest tests/test_notification_kinds.py -v`
- [ ] Step 3: Register the kinds.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: auth notification kinds (invite, password_reset)`.

## Task 2: `send_tenant` helper

**Files:** `easybiz/core/notifications/service.py`; Test `tests/test_send_tenant.py`

**Interfaces:**
- Consumes: `get_kind`, the registered `EmailChannel` via `extensions.contributors("core.notification_channels")`.
- Produces: `send_tenant(address: str, kind: str, context: dict | None = None) -> DeliveryResult` — renders the kind's title/body and sends synchronously via the **tenant's** email channel (resolve the `email` contributor and call `deliver(target=address, subject, body, data)`). Returns the channel's `DeliveryResult` (`ok=False, error="email not configured"` when the tenant hasn't enabled/configured email — no fallback to platform).

- [ ] Step 1: Failing tests (`override_settings(EASYBIZ_SECRET_KEY=…, EMAIL_BACKEND=locmem)`): with the tenant `email` channel configured+enabled, `send_tenant("x@y.z", "core.invite", {"url": "U", "target": "Acme"})` → `ok`, `mail.outbox` has one message to `x@y.z` whose body contains `U`; with email disabled → `ok=False`, outbox empty.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: send_tenant (tenant-email sync send)`.

## Task 3: Wire in-tenant invite email

**Files:** `easybiz/core/api/core_routes.py` (`create_user`); Test `tests/test_core_users_api.py` (extend) / new

**Interfaces:**
- Consumes: Task 2 `send_tenant`; existing `invites.mint_invite`/`invite_url`.
- Produces: in `create_user`, after minting the invite + building `InviteOut`, call `notifications.send_tenant(user.email, "core.invite", {"url": invite_out.url, "target": request.tenant.name})` wrapped so a failure is logged and ignored (user creation + the `UserCreatedOut` response, incl. the invite URL, are unchanged). Import the notifications service.

- [ ] Step 1: Failing tests (`EMAIL_BACKEND=locmem`, tenant email configured): `POST /api/core/users` (no password) → 201 with `invite.url`, and `mail.outbox` has one invite email to the new user; with email **not** configured → still 201 with `invite.url`, outbox empty (best-effort). Permission gate unchanged.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (best-effort try/except around the send).
- [ ] Step 4: Run → PASS (existing `test_core_users_api` green).
- [ ] Step 5: Commit `feat: email in-tenant invites via tenant email`.

## Task 4: Wire platform-operator + first-owner invite emails

**Files:** `easybiz/core/platform_api/admins.py` (or `commands.add_admin`), `easybiz/core/platform_api/commands.py` (`create_tenant`); Test `tests/test_platform_admins.py` / `tests/test_platform_tenants.py` (extend)

**Interfaces:**
- Consumes: `send_system` (platform email, public schema).
- Produces: after minting the operator invite (`add_admin`) and the first-owner invite (`create_tenant`), call `notifications.send_system(address, "core.invite", {"url": invite_out.url, "target": <platform name | tenant name>})`, best-effort (logged, flow unaffected). Both run in the public schema / brand-new tenant, so platform email is the correct path.

- [ ] Step 1: Failing tests (`EMAIL_BACKEND=locmem`, `EASYBIZ_PLATFORM_EMAIL` host set): `POST /api/platform/admins` (no password) → 201 with invite URL + one platform email; `create_tenant` with a passwordless owner → owner invite email sent; with platform email unconfigured → still succeeds, no email.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (best-effort).
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: email platform-operator + owner invites via platform email`.

## Task 5: Password forgot/reset

**Files:** Create `easybiz/core/users/password_reset.py`, model in `easybiz/core/users/models.py` (+migration), endpoints in `easybiz/core/api/auth.py`, types in `easybiz/core/api/types.py`, settings `EASYBIZ_PASSWORD_RESET_RATE`; Test `tests/test_password_reset.py`

**Interfaces:**
- Produces:
  - `PasswordResetToken` model (shared, mirrors `InviteToken`): `id`, `user` FK, `token_hash` (unique, sha256), `expires_at`, `used_at` null, `created_at`.
  - `password_reset.py`: `RESET_TTL = timedelta(hours=1)`; `mint_reset(user) -> tuple[str, PasswordResetToken]`; `accept_reset(raw_token, new_password) -> User` (atomic `select_for_update`, reject missing/used/expired as a generic `ResetError(DomainError, 400, code="reset.invalid")`, enforce `MIN_PASSWORD_LEN`, `set_password` + save + `used_at`, then **revoke all refresh families** for the user); `reset_url(raw, domain) -> f"https://{domain}/reset-password?token={raw}"`.
  - `commands.request_password_reset(email, tenant) -> None`: find an active member user by lowercased email; if found, mint a token and `send_tenant(user.email, "core.password_reset", {"url": reset_url(raw, <tenant primary domain>)})` best-effort. **No-op (and no signal) if not found.**
  - Endpoints on the tenant auth router (`/api/auth`), `auth=None`, throttled `AnonRateThrottle(settings.EASYBIZ_PASSWORD_RESET_RATE)`:
    - `POST /password/forgot` (`{email}`) → **always 204** (calls `request_password_reset`; never reveals existence).
    - `POST /password/reset` (`{token, new_password}`) → `accept_reset`; 204; `users.WeakPassword`/`ResetError` → 422/400.
  - Types `PasswordForgotIn{email}`, `PasswordResetIn{token, new_password}`.

- [ ] Step 1: Failing tests (`tests/test_password_reset.py`, `EMAIL_BACKEND=locmem`):
  - forgot for a real member → 204 + one reset email containing the reset URL; forgot for an unknown email → 204, **no email** (no enumeration);
  - reset with a valid token → 204, the user can `login` with the new password; token is single-use (second reset → 400); expired token → 400; wrong token → 400;
  - a successful reset revokes the user's existing refresh sessions (an old refresh cookie no longer rotates).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement model (+`makemigrations users`), `password_reset.py`, commands, endpoints, types, setting.
- [ ] Step 4: Run → PASS (existing `test_auth_api` green).
- [ ] Step 5: Commit `feat: password forgot/reset (tokens, no-enumeration, session revoke)`.

---

## Self-review

- **Spec coverage (Auth wiring):** in-tenant invite email ✓ (T3, tenant path), platform-operator + owner invite email ✓ (T4, platform path), password forgot/reset ✓ (T5). Deferred: standalone email verification (invite/reset acceptance proves ownership) — noted.
- **Type consistency:** `send_tenant`/`send_system` (address, kind, context) used by T3/T4/T5; `core.invite`/`core.password_reset` kinds (T1) consumed by the sends; `reset_url`/`mint_reset`/`accept_reset` (T5) mirror the `invites.py` shapes.
- **Review Focus → tests:** no-enumeration + 204 (T5), token hardening + single-use + expiry + session revoke (T5), best-effort email (T3/T4), correct send path (T2/T3), throttling (T5). Pinned.
- **Security review before the PR** — tokens + auth endpoints + session revocation. Not optional.
