# Notifications Enhancements (F9+) — Design

**Status:** draft-for-approval
**Date:** 2026-12-18
**Builds on:** F9 (slices 1–5 + 3b, all merged). Spec `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md`.

## Intent & why

F9's core is shipped and proven (live email via Resend works). This rounds it out with five enhancements the owner asked for, to make notifications production-grade: outbound webhooks (integration), real-time in-app delivery, email verification, rich HTML email, and recurring scheduled notifications. Each is largely independent; they share the `easybiz.core.notifications` module and reuse the existing delivery ledger + worker where possible.

## Decisions (from brainstorming)

- **Channels:** build the **webhook** channel now (no external account); SMS/WhatsApp/Slack stay as the documented provider pattern (a new `NotificationChannel` class + config) for later.
- **Email verification:** **soft** — track + verify + resend; accepting an invite/reset auto-verifies; **do not block login**.
- **Recurring:** **admin-defined** recurring notifications (a schedule emits a kind to recipients on a repeat), managed via API + the admin screen.
- **Real-time:** **SSE** (one-way; simpler than WebSockets; auth via the existing bearer token over a streamed `fetch`, not `EventSource`, since EventSource can't send headers and we never put tokens in URLs).
- **HTML email:** templates gain an optional HTML body sent as a multipart alternative (text body is the fallback).

## Goals / non-goals

- **Goals:** each feature works end-to-end on the current stack, reusing `notif_delivery` + `run_notifications` where it fits; all per-tenant + permission-gated; secrets encrypted (reuse Slice-2 crypto); security review before PRs touching secrets/auth.
- **Non-goals:** real SMS/WhatsApp/Slack integrations (provider pattern only); a general-purpose job scheduler (F11) — the recurring feature is a focused per-tenant scheduler in the worker; production ASGI for SSE (dev/WSGI streaming is acceptable now, with a documented caveat); full i18n; delivery analytics.

---

## Feature 1 — Outbound webhooks

**What:** a tenant registers webhook endpoints subscribed to notification *kinds*; when such a kind fires, easybiz POSTs an HMAC-signed JSON payload to each endpoint, with retries via the worker.

- **Model `notif_webhook`** (per tenant): `id`, `url`, `secret_enc` (Fernet, write-only), `kinds` (JSON list of kind keys), `is_active`, `created_at`.
- **Fan-out:** in `notify()`, after per-user deliveries, enqueue a `Delivery(channel="webhook", target=url, payload={kind, data, subject, body})` for each active webhook whose `kinds` includes the fired kind. (Reuses the ledger + worker + retries/backoff.)
- **`WebhookChannel`** (`key="webhook"`): `deliver(target=url, …)` POSTs the JSON body to `url` via `urllib.request` (stdlib — no new dep) with header `X-Easybiz-Signature: sha256=<hmac(secret, body)>`; resolves the secret by looking up `notif_webhook` by `url`; non-2xx → `DeliveryResult(ok=False)` → retried/DEAD by the worker. Registered at the `core.notification_channels` extension point.
- **API** (`core.notification.manage`): `GET/POST/PUT/DELETE /api/core/notifications/webhooks` (secret write-only). **Admin UI:** a Webhooks card in the Notifications screen.
- **Security:** SSRF surface — webhook URLs are tenant-admin supplied; require `https://`, block obvious internal hosts (localhost/127.0.0.1/169.254/private ranges) at save time; secret encrypted; sign every request. Security-reviewed before PR.

## Feature 2 — Real-time in-app (SSE)

**What:** push new in-app notifications to the open app instead of 45s polling.

- **Endpoint** `GET /api/core/notifications/stream` (authenticated) → `StreamingHttpResponse(content_type="text/event-stream")`: a server loop that, every ~3s, queries for the caller's notifications newer than the last-seen id and emits `data: {unread_count}` / new-item events, with periodic keep-alive comments; exits on client disconnect or a max lifetime (then the client reconnects).
- **Frontend:** a small `useNotificationStream` hook using the **authed `fetch`** (bearer header) + a `ReadableStream` reader that parses the event-stream and invalidates the notifications queries on each event; falls back to the existing polling if the stream errors. Replaces the fixed interval with event-driven refresh.
- **Caveat (documented):** WSGI/runserver holds a thread per open stream — fine for dev and modest tenants; production real-time at scale wants ASGI/Channels (noted as a follow-up, not built now).

## Feature 3 — Email verification (soft)

**What:** know whether a user's email is verified; let them verify/resend; never block login.

- **`User.email_verified_at`** (nullable datetime) — shared-model migration.
- **`EmailVerificationToken`** (mirror `InviteToken`: hash-stored, TTL, single-use).
- **Flow:** `create_user` with a password (non-invite) mints a token + `send_tenant(…, "core.email_verify", {url})`; `accept_invite` and `accept_reset` set `email_verified_at` (clicking either proves ownership). Endpoints: `POST /api/auth/email/verify {token}` (public, throttled) → set verified; `POST /api/auth/email/resend` (authed, throttled) → re-mint + resend. `MeOut` gains `email_verified: bool`.
- **Kind:** `core.email_verify` (email). **Soft:** login unchanged; the FE may show an unverified banner (minimal; optional).

## Feature 4 — Rich HTML email

**What:** templates can carry an HTML body; emails send multipart (HTML + text fallback).

- **`NotificationTemplate.html_body`** (TextField, blank) — migration. Kinds keep a text default; HTML is override-only.
- **`render_for`** returns `(subject, body, html)` where `html` is the rendered HTML override or `""`. `EmailChannel`/`send_tenant`/`send_system`: build `EmailMultiAlternatives(subject, body, …)` and `attach_alternative(html, "text/html")` when `html` is non-empty.
- **Template admin UI:** an optional HTML body field per (kind, channel) row; template API carries `html_body`.

## Feature 5 — Recurring scheduled notifications

**What:** admin-defined schedules that emit a notification kind to recipients on a repeat.

- **Model `notif_schedule`** (per tenant): `id`, `kind`, `recipients` (JSON: `{type: "role"|"all", role?: str}`), `context` (JSON, template vars), `frequency` (`daily|weekly|monthly`), `hour` (0–23), `weekday` (0–6, for weekly), `day` (1–28, for monthly), `is_active`, `next_run_at`, `last_run_at`, `created_at`.
- **Worker:** `run_notifications` also picks due schedules (`is_active, next_run_at <= now`), resolves recipients (role → users holding it via `UserRole`; all → active members), calls `notify(user_ids, kind, context)`, and advances `next_run_at` (computed from frequency/hour/weekday/day). Idempotent: advance `next_run_at` in the same transaction so a re-run won't double-fire.
- **API** (`core.notification.manage`): `GET/POST/PUT/DELETE /api/core/notifications/schedules`. **Admin UI:** a Schedules card.
- **Recipients scope:** v1 supports `role` (a tenant role name) and `all` (active members) — covers reminders/periodic notices without a full audience builder.

---

## Slicing (feeds the plan — build in this order, each its own PR)

1. **Webhooks** (model + fan-out + `WebhookChannel` + SSRF-guarded API + admin card) — **security review before PR** (secrets + SSRF).
2. **Email verification** (field + token + flow + endpoints + `MeOut`) — **security review before PR** (auth tokens).
3. **Rich HTML email** (template html_body + render_for + channels + admin field).
4. **Recurring schedules** (model + worker + API + admin card).
5. **Real-time SSE** (stream endpoint + FE hook, replacing polling) — last, since it's the most environment-sensitive.

## Builder-check resolutions (refinements folded in)

- **F1 webhooks — SSRF done right (security):** validate at **send** time, not just save: resolve the hostname and reject any resolved address that is loopback/private/link-local/reserved; **disable redirect following** in `urllib` (a 302 to `169.254.169.254` must not slip through); require `https://`. Save-time checks are a convenience, send-time validation is the gate.
- **F1 — carry the webhook id in the Delivery** (`payload.webhook_id`), not match-by-URL (two webhooks can share a URL); `WebhookChannel` looks up the row by id for its secret + signs.
- **F1 — fan-out placement:** emit webhook deliveries in `notify()` **before** the empty-recipients early return, so a kind with no in-app/async user recipients still reaches subscribed webhooks. Webhooks fire for kinds emitted via `notify()`; the sync auth sends (`send_tenant`/`send_system` invites/reset) are not webhooked (by design). `Delivery.target` widened for long URLs.
- **F2 SSE — token/reconnect:** the stream uses the in-memory access token (kept fresh by the app's normal axios-refresh traffic); it is **best-effort layered on polling** — on any stream error/401/max-lifetime-without-a-fresh-token, the hook silently falls back to the existing interval polling. Stream lifetime kept well under the 15-min JWT TTL.
- **F3 — lightweight (owner decision):** verified flag + auto-verify on invite/reset accept + `MeOut.email_verified` + a `verify` endpoint + an authed `resend`. The practical emitter is **resend** (signup is invite-based and invite-accept auto-verifies); the dedicated flow exists for the rare unverified account and a future email-change flow.
- **F4 — HTML on the async path:** `notify()` stores `payload.html` (rendered HTML override, else `""`); widen `NotificationChannel.deliver(*, target, subject, body, data, html="")` (in-app/log/webhook ignore it; email `attach_alternative` when non-empty); the worker passes `payload.get("html","")`. `send_system` (public schema) renders code defaults only — no tenant `html_body` there (acceptable).
- **F5 — per-tenant timezone (owner decision):** add `Tenant.timezone` (shared-schema migration, default `"UTC"`). Schedules compute `next_run_at` in the tenant's zone via `zoneinfo` (store UTC); the **POST** computes the initial `next_run_at` (not only the worker). A timezone control ships in the Notifications admin (tenant-wide; may move to a general settings home later). Recipient resolution: worker loads the `Tenant` by schema name; `role` recipients are intersected with active membership; `all` = active members.
- **Minor:** new settings `EASYBIZ_EMAIL_VERIFY_RATE`/`EASYBIZ_EMAIL_RESEND_RATE` (default `5/m`); webhook subject/body via `render_for(kind, "webhook", ctx)` (falls back to defaults); migration default `email_verified_at = null` for existing users.

## What's left to the builder

- Exact SSE loop timing/keep-alive/max-lifetime; the FE stream-parse + reconnect/backoff details.
- `next_run_at` computation specifics per frequency (DST handling: compute in UTC, document).
- Webhook payload envelope shape (versioned `{id, kind, data, created_at}`), and the internal-host denylist specifics.
- Whether the unverified-email banner ships in this batch or is deferred (soft verification works without it).
- Reuse vs extend `render_for`'s return tuple for HTML (builder picks the minimal signature change; update all call sites).
