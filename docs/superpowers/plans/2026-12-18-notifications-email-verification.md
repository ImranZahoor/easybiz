# Notifications F9+ Slice 2 — Email Verification (lightweight)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Track whether a user's email is verified; let them verify (link) and resend; **don't block login**. Accepting an invite or a password reset auto-verifies (clicking the link proves ownership).

**Spec:** `docs/superpowers/specs/2026-12-18-notifications-enhancements-design.md` (Feature 3, lightweight). Builds on F9 (merged).

## Global Constraints

- Backend tests on **real PostgreSQL**; email via `locmem`. House style; `DomainError`; **minimal inline comments**.
- Tokens mirror `InviteToken`/`PasswordResetToken`: sha256 hash-stored, TTL, single-use, generic error (no enumeration). Public endpoints throttled (`AnonRateThrottle`); authed resend throttled (`AuthRateThrottle`).
- `User` is a **shared** (public-schema) model — the `email_verified_at` migration is on the shared schema.
- **Security review REQUIRED before the PR** (auth tokens).

## Review Focus

- **No enumeration / token hardening:** verify endpoint returns a generic error for missing/used/expired; hash-only storage; single-use; TTL enforced (Task 1/3).
- **Auto-verify on accept:** invite-accept and reset both set `email_verified_at` in the same transaction as the password change (Task 2).
- **Soft:** login behavior is unchanged; `/me` reports `email_verified` (Task 3).
- **Caller-scoped resend:** resend verifies the caller's own email only; throttled (Task 3).

---

## Task 1: `email_verified_at` + verification token + kind + settings

**Files:** `easybiz/core/users/models.py` (+migration), `easybiz/core/users/email_verification.py` (new), `easybiz/core/notifications/kinds.py`, `config/settings.py`; Test `tests/test_email_verification.py`

**Interfaces — Produces:**
- `User.email_verified_at` (nullable datetime); `EmailVerificationToken` (mirror `PasswordResetToken`: `user` FK, `token_hash` unique, `expires_at`, `used_at`, `created_at`).
- `email_verification.py`: `VERIFY_TTL = timedelta(days=3)`; `mint_verification(user) -> (raw, row)`; `accept_verification(raw_token) -> User` (atomic `select_for_update`, generic `VerificationError(DomainError, 400, "verify.invalid")` for missing/used/expired, set `user.email_verified_at = now` + `row.used_at = now`); `verify_url(raw, domain)` → `…/verify-email?token=`; `request_verification(user, tenant)` → mint + `send_tenant(user.email, "core.email_verify", {url})` (best-effort, logged).
- Kind `core.email_verify` (email): title "Verify your email", body "Confirm your email: {{ url }}".
- Settings `EASYBIZ_EMAIL_VERIFY_RATE` / `EASYBIZ_EMAIL_RESEND_RATE` (default `5/m`).

- [ ] Step 1: Failing tests — `mint_verification` stores only a hash; `accept_verification` sets `email_verified_at` + single-use (2nd → `VerificationError`); expired/garbage → `VerificationError`; `get_kind("core.email_verify")` has `email`.
- [ ] Step 2: Run → FAIL. `uv run pytest tests/test_email_verification.py -v`
- [ ] Step 3: Add field + model (+`makemigrations users`), `email_verification.py`, kind, settings.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: email verification token + email_verified_at + verify kind`.

## Task 2: Auto-verify on invite / reset accept

**Files:** `easybiz/core/users/invites.py`, `easybiz/core/users/password_reset.py`; Test extend `tests/test_invites.py` / `tests/test_password_reset.py`

**Interfaces:**
- `accept_invite`: set `user.email_verified_at = now` in the same save (`update_fields=["password", "email_verified_at"]`).
- `accept_reset`: same.

- [ ] Step 1: Failing tests — after `accept_invite(raw, pw)` the user's `email_verified_at` is set; after `accept_reset(raw, pw)` likewise.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run → PASS (existing invite/reset tests green).
- [ ] Step 5: Commit `feat: auto-verify email on invite/reset accept`.

## Task 3: Verify / resend endpoints + `/me`

**Files:** `easybiz/core/api/auth.py`, `easybiz/core/api/types.py`; Test `tests/test_email_verify_api.py`

**Interfaces:**
- `EmailVerifyIn {token}`. `MeOut` gains `email_verified: bool`.
- `POST /api/auth/email/verify` (`auth=None`, throttled `EASYBIZ_EMAIL_VERIFY_RATE`) → `accept_verification(token)`; 204; `VerificationError` → 400 (generic via handler).
- `POST /api/auth/email/resend` (`auth=authenticated`, throttled `EASYBIZ_EMAIL_RESEND_RATE`) → `request_verification(request.auth, request.tenant)`; 204.
- `me()` → `email_verified = user.email_verified_at is not None`.

- [ ] Step 1: Failing tests — resend (authed, tenant email configured) → 204 + one `core.email_verify` delivery/outbox containing the verify URL; verify with a valid token → 204 and `/me.email_verified` true; invalid token → 400; `/me` shows `email_verified` false before and true after.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement endpoints + `MeOut` field + `me()`.
- [ ] Step 4: Run → PASS (existing `test_auth_api` green).
- [ ] Step 5: Commit `feat: email verify/resend endpoints + email_verified on /me`.

---

## Self-review

- **Spec coverage (F3 lightweight):** field + token ✓ (T1), auto-verify on accept ✓ (T2), verify/resend + `/me` ✓ (T3), no login block (unchanged). FE banner intentionally deferred (soft; `/me.email_verified` is exposed for a later banner).
- **Type consistency:** `accept_verification`/`request_verification` (T1) → endpoints (T3); `core.email_verify` kind (T1) → `request_verification`/`send_tenant`.
- **Review Focus → tests:** token hardening + no-enumeration (T1/T3), auto-verify (T2), caller-scoped resend + throttle (T3). Pinned.
- **Security review before the PR.**
