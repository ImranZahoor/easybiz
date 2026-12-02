# A4 — Platform Operators (invite-based) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the platform **Operators** screen (list + add + remove) with operator onboarding via the **invite flow** (consistent with tenant owners): adding an operator takes only an email; the new operator gets a shown-once invite link to set their own password on the platform app.

**Architecture:** Reuse the owner-invite infra (`InviteToken`, `mint_invite`, `accept_invite`). Backend: `add_admin` with no password → create the admin user with an unusable password + mint an invite pointed at the **platform app host** + return it shown-once; a public **`POST /api/platform/auth/accept-invite`** sets the password (the existing accept-invite is on the TENANT api / subdomains — the platform app runs on the bare host, so it needs its own public accept endpoint). Frontend: Operators list/add/remove + a platform set-password page.

**Tech Stack:** Django + django-ninja (platform API, public-host) + React/TS + the generated platform client.

**Spec:** `docs/superpowers/specs/2026-12-02-easybiz-owner-invite-flow-design.md` (same pattern, for operators) + `frontend/design-notes/platform-admin.md` screen 5 (Operators — but the Operator/Admin ROLE tiers are deferred/invented; A4 is a flat admin list).

## Global Constraints
- Reuse `easybiz/core/users/invites.py` (`mint_invite`, `accept_invite`, `_hash`) + `InviteToken`. Operators ARE platform admins (`is_platform_admin=True`); no role tier (deferred).
- `AdminIn{email, password?, name?}`, `AdminOut{id, email, name?}`. Backend add currently REQUIRES a password for a new admin (`commands.py` WeakPassword); change: optional → unusable password + invite when absent.
- The operator invite URL points at the **platform app host** (not a tenant domain). `invite_url` takes a domain — for operators, pass the platform host (e.g. from a setting `EASYBIZ_PLATFORM_HOST` or the request host). The accept endpoint must be reachable on the platform (bare) host → add it to the platform API (`config.urls_public` serves `/api/platform`).
- The public platform accept-invite endpoint: `auth=None`, throttled (reuse `AnonRateThrottle`), generic errors (non-enumerating) — same security posture as the tenant one.
- `remove_admin` already enforces "cannot remove yourself or the last admin" — surface those (409) in the UI; show "(you)" / "can't be removed" per the design.
- Backend tests on real Postgres. **Security review before the backend PR** (new public platform auth endpoint + admin creation). House style: terse docstrings, imports at top, no `any`/`@ts-ignore`.
- Gate: backend `uv run pytest`; frontend typecheck/test/build. No co-author/emoji lines.

## Review Focus
- **Add operator without password → invite, can't log in yet** — a new operator has an unusable password + a shown-once invite; platform login fails until accepted → Task 1/2 test.
- **Platform accept-invite is reachable on the platform host + public + non-enumerating** → Task 2 test.
- **Can't remove self / last admin** — the backend 409s; the UI disables/omits remove for "(you)" and the last admin → Task 4 test.
- **Existing-user add** — adding an operator whose email is already a platform admin / existing user behaves sanely (no duplicate invite for someone who can already log in) → Task 1 test.
- **Shown-once** — the operator invite link is only in the add response, surfaced once, not re-fetchable → Task 1/3 test.

---

## PART A — Backend (PR 1, branch `a4-platform-operators` → keep BE here, stack FE)

### Task 1: `add_admin` optional password + invite; `AdminCreatedOut`

**Files:**
- Modify: `easybiz/core/platform_api/commands.py` — `add_admin`: for a NEW user with no password → `create_user` (unusable password) + `mint_invite`; existing user → keep current (no invite if they can already log in; mint only if they have no usable password, mirroring the owner fix). Return the raw invite when minted.
- Modify: `easybiz/core/platform_api/types.py` — `AdminCreatedOut{ admin: AdminOut, invite: InviteOut | None }` (reuse `InviteOut{url, expires_at}`).
- Modify: `easybiz/core/platform_api/admins.py` — `POST /admins` response `{201: AdminCreatedOut}`; build the invite URL with the platform host.
- Test: `tests/test_platform_admins.py` (or wherever admin tests live).

- [ ] **Step 1: Write failing tests** — `POST /admins {email}` (no password) → 201, the admin user exists with `is_platform_admin=True` + unusable password, can't log in via `/api/platform/auth/login`, and the response has `invite{url (platform host), expires_at}`. Accepting the invite (Task 2) then lets them log into the platform. `POST /admins {email, password≥10}` → 201, logs in immediately, `invite` None (back-compat). Adding an existing platform admin → sane (no new invite if they have a usable password). Invite only in the add response, not re-fetchable via `GET /admins`.
- [ ] **Step 2–4: Run → FAIL → implement → PASS** (+ full suite green).
- [ ] **Step 5: Commit** "add_admin: optional password, invite new operators (shown once)".

### Task 2: Public platform accept-invite endpoint

**Files:**
- Modify: `easybiz/core/platform_api/auth.py` — `POST /auth/accept-invite` (`auth=None`, throttled): `AcceptInviteIn{token, password}` → `invites.accept_invite` → 204; generic errors (invalid/expired → 400 `invite.invalid`; weak → 422). (Same helper the tenant endpoint uses.)
- Modify: `easybiz/core/platform_api/types.py` — reuse/define `AcceptInviteIn{token, password}` (or import).
- Test: `tests/test_platform_admins.py` / a platform auth test.

- [ ] **Step 1: Write failing tests** — `POST /api/platform/auth/accept-invite {token, password≥10}` for an invited operator → 204, and they can THEN log into the platform (couldn't before); used/expired/unknown → 400 generic (non-enumerating, byte-identical); weak → 422; endpoint is public (auth=None) + throttled.
- [ ] **Step 2–4: FAIL → implement → PASS.**
- [ ] **Step 5: Commit** "Add public platform accept-invite endpoint".

### Task 3: Regenerate the platform client

- [ ] `refresh-platform-schema` + `generate`; confirm `AdminCreatedOut` + the platform accept-invite appear; typecheck the package. Commit "Regenerate platform client for operator invites".

> PART A ships as PR 1 (+ security review). PART B (FE) stacks on it.

---

## PART B — Frontend (PR 2, stacked)

### Task 4: Operators screen (list + add + remove)

**Files:**
- Create: `frontend/apps/shell/src/platform/Operators.tsx` + `operators.ts` (hooks: `useOperators`, `useAddOperator`, `useRemoveOperator`).
- Modify: `frontend/apps/shell/src/platform/routes.tsx` — `/operators` → `Operators` (replace ComingSoon).
- Test: `Operators.test.tsx`.

- [ ] **Step 1: Write failing tests** — lists operators (email, name); the current operator shows "(you)" and has no Remove (and the last admin can't be removed — surface the 409 or omit); **Add operator** (a Dialog/SidePanel: email only, per the invite flow) → `AddAdmin({email})` → on success shows the **shown-once invite** (url + copy) OR, if a password path is kept, handles it; Remove → `RemoveAdmin(id)` with a 409 (self/last) surfaced. Mutations invalidate the list. Mirror the A2/Tenant-detail error handling.
- [ ] **Step 2–4: FAIL → implement → PASS.**
- [ ] **Step 5: Commit** "Add platform Operators screen (list, invite-add, remove)".

### Task 5: Platform set-password (accept-invite) page

**Files:**
- Create: `frontend/apps/shell/src/platform/PlatformAcceptInvite.tsx`.
- Modify: `frontend/apps/shell/src/platform/routes.tsx` — public `/accept-invite` (sibling of the platform `/login`, outside the auth guard).
- Test: `PlatformAcceptInvite.test.tsx`.

- [ ] **Step 1: Write failing tests** — mirror the tenant `AcceptInvite`: reads `?token`; no token → invalid-link state; valid ≥10 password → platform accept-invite hook → navigate to the platform `/login` with a success hint; 400 → "invalid or expired"; 422 → inline. Public (not behind the platform auth guard).
- [ ] **Step 2–4: FAIL → implement → PASS.**
- [ ] **Step 5: Commit** "Add platform accept-invite set-password page".

---

## Notes for the executor
- Operators = internal platform admins (your staff), NOT tenant users. Flat list (no Operator/Admin tier — deferred/invented).
- The invite flow mirrors the owner's: email-only add → unusable password + shown-once invite (platform host) → operator sets their own password on the platform app → logs into the platform console.
- Reuse `invites.py` + the owner flow's FE patterns (AcceptInvite page, shown-once panel) — platform-flavored (platform hooks, platform host, platform /login).
