# Owner invite flow — frontend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make Create-tenant work end-to-end: (1) a public tenant-side **set-password / accept-invite** page the owner visits to establish their password, and (2) the platform wizard surfacing the **invite link shown-once** on success.

**Architecture:** Backend (PR #46) now: `POST /tenants` → `TenantCreatedOut { tenant, owner_invite: InviteOut{url, expires_at} | null }`; public `POST /api/auth/accept-invite` (`AcceptInviteIn{token, password}`). Frontend adds a public tenant route `/accept-invite` and updates the platform wizard's success handling.

**Tech Stack:** React 18 + TS strict + React Router v7 + TanStack Query + @easybiz/ui + the generated clients.

**Spec:** `docs/superpowers/specs/2026-12-02-easybiz-owner-invite-flow-design.md`.

## Global Constraints
- Tenant app routes: `/login` is a PUBLIC top-level route in `apps/shell/src/app/routes.tsx` (not under `RequireAuth`). Add `/accept-invite` the same way (public, outside the authed shell).
- Generated: tenant `useEasybizCoreApiAuthAcceptInvite` (body `AcceptInviteIn{token, password}` → 204); the invite url is `https://{domain}/accept-invite?token=...`, so the page reads `?token` from the query string.
- Reuse `@easybiz/ui` `PasswordField` (Show/Hide) for the new password; password ≥10 (match the server) validated client-side; map the envelope errors (invalid/expired → the generic message; weak → 422 inline).
- House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **No token in the URL after use / not leaked** — the page reads the token from the query but doesn't persist/log it; on success it navigates to /login (clean URL) → Task 1 test.
- **Missing/blank token** — visiting `/accept-invite` with no `?token` shows a clear "invalid link" state, not a crash → Task 1 test.
- **Invalid/expired token** — the server's generic 400 surfaces as a friendly "This invite is invalid or expired" with a path forward (contact your operator), not a raw error → Task 1 test.
- **Weak password** — <10 blocked client-side with the rule; a server 422 also surfaces inline → Task 1 test.
- **Wizard shown-once** — on create success WITH an `owner_invite`, the wizard shows the link once (copyable) and does NOT silently navigate away losing it; a create WITHOUT an invite (password/existing-owner path) navigates straight to the tenant → Task 2 test.

---

### Task 1: Public accept-invite (set-password) page — tenant app

**Files:**
- Create: `apps/shell/src/routes/AcceptInvite.tsx`
- Modify: `apps/shell/src/app/routes.tsx` — add `{ path: '/accept-invite', element: <AcceptInvite /> }` as a PUBLIC top-level route (sibling of `/login`, outside `RequireAuth`).
- Test: `apps/shell/src/routes/AcceptInvite.test.tsx`

**Interfaces:**
- Consumes: `useEasybizCoreApiAuthAcceptInvite`, `useSearchParams` (read `token`), `@easybiz/ui` (Field, PasswordField, Button, Alert), `useNavigate`, `ApiError`.

- [ ] **Step 1: Write failing tests** — with `?token=abc`: renders a set-password card (a tenant-branded heading like "Set your password", a new-password `PasswordField`, "Set password" button); submitting a valid (≥10) password calls `AcceptInvite({ data: { token: 'abc', password } })` then navigates to `/login` (with a success hint); a <10 password is blocked client-side with the rule; a server 400 (invalid/expired) surfaces "This invite is invalid or expired" and does NOT navigate; a server 422 surfaces inline; visiting with NO `?token` shows an "invalid link" message and no form/submit.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the page (read `?token`; if absent → invalid-link state; else the form → accept-invite → /login on 204; errors via the envelope). Mount the public route.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add public accept-invite set-password page".

---

### Task 2: Wizard surfaces the invite shown-once — platform

**Files:**
- Modify: `apps/shell/src/platform/CreateTenant.tsx`
- Test: `apps/shell/src/platform/CreateTenant.test.tsx`

- [ ] **Step 1: Update tests** — on create success when `created.owner_invite` is present, the wizard shows a **success/confirmation state** with the invite **url shown once** (copyable — a readonly field or text + a Copy affordance) and a note to send it to the owner, plus a "Go to tenant" action → `/tenants/{slug}`; it does NOT auto-navigate away (so the link isn't lost). When `created.owner_invite` is null (password/existing-owner path), it navigates straight to `/tenants/{slug}` as before. (The existing success test → split into the two cases.)
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the success branching: capture `created.owner_invite`; if present render the shown-once panel (the url + expiry + copy + "Go to tenant"); else navigate immediately. Keep the 409/422/401 handling unchanged.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Create-tenant: surface the owner invite link shown-once".

---

## Notes for the executor
- The accept-invite page is PUBLIC (no auth) — the owner has no account access yet. Don't wrap it in RequireAuth; it's a sibling of /login.
- Shown-once: the raw token/url only comes back in the create response — once the operator leaves the success state it's gone. Make copying easy; don't persist it.
- Reuse A2's `handleMutationError` error-surfacing idea where it fits; keep the backend's generic invite error as the user-facing "invalid or expired" copy.
