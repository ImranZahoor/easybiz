# Owner onboarding — invite flow (no plaintext password at tenant creation)

**Status:** design (recorded for later build — owner decision: do this properly via an invite flow, not a password field on the wizard). Date: 2026-12-02.

## The problem
Creating a tenant currently requires the operator to type the **owner's password** (backend
`create_tenant` → `kernel/tenants.py:69`: a new owner needs a password ≥10 chars). The A3 wizard
(correctly, per the design, which shows only "Owner email · First user, gets the owner role") does NOT
collect a password, so every create fails with "owner password must be at least 10 characters".

Typing another person's password into a form is also a poor security/UX pattern (it's one of the
Prohibited actions for exactly this reason). The owner should set their own credential, or be forced to
change a temporary one — not have an operator choose it.

## Goal / Non-goals
**Goal:** an operator creates a tenant by providing only the owner's **email**; the owner establishes
their own password via an invite, or is forced to change a temporary one on first login. No operator
ever types the owner's real password.
**Non-goals:** a full email/notification system (email is an invented/no-backend feature here — the
invite is delivered out-of-band for now); SSO/MFA onboarding (separate, deferred).
**Anti-goals:** keeping the "operator types the owner's password" field; leaving the owner account
usable with a password the operator knows.

## Decision: owner is provisioned "invited", sets their own password

`create_tenant` stops requiring `owner_password`. Instead it provisions the owner user in an
**invited / must-set-password** state and mints a single-use **invite token**. Two acceptable variants
(owner flagged both — pick one at build time):

- **(A) Invite link (preferred "proper" flow):** the backend returns an invite token/URL; the owner
  visits it and sets their own password (token single-use, expiring). First login works thereafter.
- **(B) Temp password + forced change:** the operator (or the backend) sets a temporary password, the
  owner account is flagged `must_change_password`, and the owner is forced to set a new one on first
  login before anything else works.

Both need: an **invited/must-set-password user state**, a **set-password-via-token** (A) or
**force-change-on-first-login** (B) path, and — since there's no email channel — the invite link / temp
credential is **shown once to the operator** (like the API-key "shown once" pattern) to hand to the
owner out-of-band. When an email channel exists later, the invite is emailed instead.

### Why this over the current state / a wizard password field
- Operator-typed owner passwords are a security anti-pattern and the exact thing the create-flow should
  avoid; it also makes the operator custodian of a credential they shouldn't hold.
- The design already omits a password field (email-only), so this realizes the intended UX.
- "Shown once to the operator" is a pragmatic bridge until email exists — no new infra, reuses the
  key-shown-once convention.

## Rollout (paired BE+FE)
1. **BE:** `create_tenant` no longer requires `owner_password` (make it truly optional / ignored for the
   new-owner path); provision the owner as invited (`must_set_password`/`is_invited`); mint a single-use
   expiring invite token; return it (and/or a temp credential) in the create response (shown-once).
   Add the set-password-by-token endpoint (A) and/or the force-change-on-first-login gate (B). Tests on
   real Postgres: create-without-password succeeds, owner can't log in until password set, token single-use.
2. **FE (platform):** the A3 wizard submits with no password (already does) and, on 201, surfaces the
   invite link / temp credential **shown once** (a confirmation panel) for the operator to copy, then
   navigates to the tenant.
3. **FE (tenant):** the owner's **set-password / first-login-change** screen (token form or forced-change
   after login).
4. Later: deliver the invite by **email** once the notification/email channel is built (currently invented).

## What's left to the builder
Choose variant A vs B (or both) at plan time; the invited user-state + token/force-change mechanics +
the shown-once surfacing are specified above. This unblocks the A3 Create-tenant wizard (which is
UI-complete; only the submit is blocked by the current password requirement). Until this ships, the
wizard's final "Create tenant" step cannot succeed against the real backend.

## Impact on A3 (#45)
The A3 wizard's steps 1–4 and submit wiring are complete and correct; the ONLY thing blocking a working
create is the backend owner-password requirement, which this flow removes. A3 can merge as the
UI (create pending this flow), or hold until this lands — owner's call.
