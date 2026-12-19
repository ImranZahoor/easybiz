# Notifications Enhancements — Slice 1: Outbound Webhooks

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** A tenant registers webhook endpoints subscribed to notification *kinds*; when such a kind is emitted via `notify()`, easybiz POSTs an HMAC-signed JSON envelope to each endpoint, delivered through the existing `notif_delivery` worker (retries/backoff/DEAD). SSRF-guarded at save **and** send.

**Architecture:** `notif_webhook` (per tenant, encrypted secret). `notify()` fans out a `Delivery(channel="webhook", target=url, payload={subject, body, data:{kind, context, webhook_id}})` per active subscribed webhook — before the empty-recipients early return, so recipient-less kinds still reach webhooks. `WebhookChannel` (extension point) POSTs the signed envelope via `urllib` with redirects disabled + send-time IP validation; the worker handles retries.

**Spec:** `docs/superpowers/specs/2026-12-18-notifications-enhancements-design.md` (Feature 1 + Builder-check resolutions). Builds on F9 (merged).

## Global Constraints

- Backend tests on **real PostgreSQL**; no real network (mock `urllib.request.urlopen`; use literal public-IP URLs so SSRF validation needs no DNS). House style: `queries.py`/`commands.py`/thin `api.py`; `DomainError`; **minimal inline comments**; imports at top.
- Secrets encrypted via Slice-2 `core.crypto` (write-only over the API). Channel-config/webhook endpoints gated by `core.notification.manage`.
- **Security review REQUIRED before the PR** (SSRF + secrets + outbound HTTP).

## Review Focus

- **SSRF at send time:** a webhook whose host resolves to loopback/private/link-local/reserved must not be POSTed; redirects are not followed; non-`https` rejected. Save-time check is convenience; send-time is the gate (Task 1 + Task 2).
- **Signature correctness:** `X-Easybiz-Signature: sha256=<hmac_sha256(secret, body)>` over the exact bytes sent; secret resolved by `webhook_id` (not URL) (Task 2).
- **Fan-out:** fires for every active webhook whose `kinds` includes the emitted kind, including when there are no in-app/async user recipients; not for other kinds; one delivery per webhook (Task 2).
- **Secret never exposed:** CRUD responses show `secret_configured` only; 403 without the permission; invalid URL rejected (Task 3).

---

## Task 1: `notif_webhook` model + SSRF validator + commands/queries

**Files:** `models.py` (+migration), `webhooks.py` (new — `validate_webhook_url`), `commands.py`, `queries.py`; Test `tests/test_notif_webhooks.py`

**Interfaces — Produces:**
- `Webhook` model (`db_table="notif_webhook"`): `id` UUID, `url` (CharField 500), `secret_enc` (TextField), `kinds` (JSON list[str]), `is_active` (bool default True), `created_at`.
- `webhooks.validate_webhook_url(url) -> None` (raises `DomainError(…, 400)`): requires `https://`; resolves the host via `socket.getaddrinfo` and rejects any resolved address that is loopback/private/link-local/reserved/unspecified (use `ipaddress`); used by both save and send.
- `commands.set_webhook(webhook_id | None, *, url, kinds, is_active, secret=None) -> Webhook` (validates URL + kinds-exist; encrypts secret when provided/non-empty; create or update); `commands.delete_webhook(webhook_id)`.
- `queries.list_webhooks() -> [{id, url, kinds, is_active, secret_configured}]` (no secret); `queries.active_webhooks_for_kind(kind) -> list[Webhook]`.

- [ ] Step 1: Failing tests — model roundtrip; `validate_webhook_url` rejects `http://…`, `https://127.0.0.1`, `https://10.0.0.1`, accepts `https://93.184.216.34`; `set_webhook` stores an encrypted secret (`secret_enc != plaintext`) and `list_webhooks` omits it; `active_webhooks_for_kind` returns only active + subscribed.
- [ ] Step 2: Run → FAIL. `uv run pytest tests/test_notif_webhooks.py -v`
- [ ] Step 3: Implement model (+`makemigrations notifications`), `webhooks.py`, commands, queries.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: notif_webhook model + SSRF URL validator`.

## Task 2: `WebhookChannel` + `notify()` fan-out

**Files:** `channels.py`, `providers.py`, `service.py` (`notify`); Test `tests/test_webhook_channel.py`

**Interfaces:**
- `WebhookChannel` (`key="webhook"`): `deliver(*, target, subject, body, data)` → resolve `Webhook` by `data["webhook_id"]` (missing/inactive → `DeliveryResult(ok=False)`); build envelope `{"kind": data["kind"], "data": data["context"], "subject": subject, "body": body}` → `json.dumps`; `webhooks.validate_webhook_url(target)` (send-time); POST via `urllib.request` with a custom opener that **does not follow redirects** + header `X-Easybiz-Signature: sha256=<hmac>`; 2xx → ok, else/exception → `DeliveryResult(ok=False, error=…)`. Registered in `providers.py`.
- `notify()`: before `if not recipients: return []`, enqueue for each `active_webhooks_for_kind(kind)` a `Delivery(channel="webhook", target=wh.url, status=PENDING, payload={"subject": subject_for_webhook, "body": body_for_webhook, "data": {"kind": kind, "context": context, "webhook_id": str(wh.id)}})`. Render subject/body via `render_for(kind, "webhook", context)`. (Subject/body computed even when there are no user recipients.)

- [ ] Step 1: Failing tests — `notify([], kind)` with an active webhook subscribed → one `Delivery(channel="webhook")` enqueued (recipient-less still fans out); a webhook not subscribed to the kind → none; `WebhookChannel.deliver` with `urlopen` mocked returning 200 → ok + called with an `X-Easybiz-Signature` header matching `hmac_sha256(secret, body)`; a 500 response → `ok=False`; a `target` resolving to a private IP → `ok=False` without calling `urlopen`; redirects disabled (opener has no redirect handler).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `WebhookChannel`, register it, add the `notify()` fan-out.
- [ ] Step 4: Run → PASS (existing `test_notify_deliveries`/`test_run_notifications` green — non-webhook behavior unchanged).
- [ ] Step 5: Commit `feat: WebhookChannel + notify() webhook fan-out`.

## Task 3: Webhook CRUD API

**Files:** `schemas.py`, `api.py`; Test `tests/test_notif_webhooks_api.py`

**Interfaces** (auth = `perm("core.notification.manage")`):
- `WebhookOut {id, url, kinds, is_active, secret_configured}`, `WebhookIn {url, kinds, is_active, secret?}`.
- `GET /api/core/notifications/webhooks` → list; `POST /webhooks` → create; `PUT /webhooks/{id}` → update (empty secret preserves); `DELETE /webhooks/{id}` → 204.

- [ ] Step 1: Failing tests — POST (valid https public-IP URL + kinds + secret) → 201; GET shows it with `secret_configured: true`, no secret value; PUT with empty secret keeps the secret; POST with `http://`/private URL → 400; all 403 without `core.notification.manage`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement schemas + routes (mount on the notifications router).
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: webhook CRUD API`.

## Task 4: Webhooks admin card

**Files:** regen `api-client`; `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.tsx`; Test extend `NotificationsAdmin.test.tsx`

**Interfaces:**
- Consumes the generated webhook hooks.
- Produces a **Webhooks** card: a list of webhooks (url, kinds, enabled, secret-configured) with edit/delete, and an add form (url + kind multi-select from `/kinds` + enable + write-only secret). Save → POST/PUT; empty secret omitted.

- [ ] Step 1: Regen client (routes from Task 3 must exist).
- [ ] Step 2: Failing test — mock the hooks; the card lists a webhook + an add form; saving a new webhook with an empty secret omits `secret`; create calls the POST.
- [ ] Step 3: Run → FAIL. `bun run --filter '@easybiz/shell' test -- --run src/routes/notifications/NotificationsAdmin.test.tsx`
- [ ] Step 4: Implement the card; keep typecheck clean.
- [ ] Step 5: Run → PASS + typecheck.
- [ ] Step 6: Commit `feat: webhooks admin card`.

---

## Self-review

- **Spec coverage (F1 + resolutions):** model + encrypted secret ✓ (T1), SSRF at save+send + no redirects + https-only ✓ (T1/T2), id-keyed secret + signature ✓ (T2), fan-out before empty-recipients ✓ (T2), CRUD secret-write-only + gated ✓ (T3), admin card ✓ (T4).
- **Type consistency:** `active_webhooks_for_kind` (T1) → `notify()` fan-out (T2); `validate_webhook_url` (T1) used by save (T1) + send (T2); `WebhookOut.secret_configured` ↔ `list_webhooks` (T1/T3).
- **Review Focus → tests:** SSRF send-time + redirects (T2), signature + id-keyed secret (T2), fan-out incl. recipient-less (T2), secret-hidden + authz + invalid-URL (T3). Pinned.
- **Security review before the PR** (SSRF + secrets + outbound HTTP). Not optional.
