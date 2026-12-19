# Notifications Slice 2 — Delivery Pipeline + Email + Per-Tenant Config + Worker

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add asynchronous delivery: an `email` channel sending through **per-tenant** SMTP config with **encrypted** credentials, a `notif_delivery` ledger, and a per-tenant polling **worker** (`run_notifications`) that renders + delivers with retries, backoff, and scheduling. In-app stays synchronous (Slice 1). The admin UI for channel config is deferred (follow-up); configuration here is via the API.

**Architecture:** `notify()` now writes a `notif_delivery` row per effective *async* channel (in-app still writes `notif_notification` directly). The worker polls due deliveries per tenant, resolves the channel provider from the `core.notification_channels` extension point, calls `deliver()`, and records the outcome. Channel credentials live in a per-tenant `notif_channel_config` table, encrypted at rest with Fernet (`core/crypto.py`, env `EASYBIZ_SECRET_KEY`). A separate env-level **platform** email config powers `send_system()` for bootstrap/operator sends (public schema / brand-new tenant).

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, `cryptography` (Fernet), Django email framework; pytest on real PostgreSQL + `locmem` email backend.

**Spec:** `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md` (Slice 2). Builds on Slice 1 (merged): `Notification`, kind registry, `NotificationChannel` contract, `InAppChannel`, `notify()`, `core.notification_channels` extension point, `extensions.contributors()` core support.

## Global Constraints

- Backend tests on **real PostgreSQL**; email via `override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")` + `django.core.mail.outbox`. Never real SMTP in tests.
- House style: `queries.py`/`commands.py`/thin `api.py`; `DomainError` subclasses; `StrEnum` enums with `.choices()`; terse docstrings; imports at top.
- **Secrets:** channel credentials are encrypted at rest (Fernet). Secrets are **write-only** over the API — never returned in any response (show `configured: true/false`). If `EASYBIZ_SECRET_KEY` is absent, a channel that needs a secret is treated as **not configured** (disabled), never fail-open.
- In-app is always-enabled (needs no `notif_channel_config`); async channels (email, …) are enabled only when their `notif_channel_config.is_enabled` is true.
- **Security review REQUIRED before the PR** (secrets handling + new management-scoped endpoints) — per the house rule.
- Do NOT `git add` untracked docs/.DS_Store/`.env`/`install.sh`/`frontend/*` noise.

## Review Focus

- **Secret at rest & in transit:** a stored `notif_channel_config.secret_enc` must never equal the plaintext, must round-trip only via `crypto`, and must never appear in any API response or log (Task 2 asserts stored != plaintext and GET omits it).
- **No key ⇒ disabled, not fail-open:** with `EASYBIZ_SECRET_KEY` unset, setting a secret errors clearly and the email channel is treated as unconfigured — not sent in cleartext, not crashed (Task 1 + Task 2).
- **Per-tenant isolation of config & delivery:** one tenant's channel config/credentials and deliveries never leak into another schema (Task 2/5 run under distinct tenants).
- **Worker resilience:** one failing delivery (or one failing tenant) must not stop the sweep; failures retry with capped backoff and go DEAD after the cap; a redelivery of a `sent` row is not re-sent (Task 5).
- **Scheduling boundary:** a delivery with `scheduled_for` in the future is not delivered early (Task 5).
- **`core.notification.manage` gate:** channel-config read/write is rejected without the permission (Task 2).

---

## Task 1: Crypto helper + settings (secret key, platform email, dependency)

**Files:** Create `easybiz/core/crypto.py`; Modify `config/settings.py`, `pyproject.toml`; Test `tests/test_crypto.py`

**Interfaces — Produces:**
- `easybiz/core/crypto.py`: `is_configured() -> bool` (a valid `EASYBIZ_SECRET_KEY` present); `encrypt(plaintext: str) -> str` (raises `CryptoUnavailable` if not configured); `decrypt(token: str) -> str | None` (None if not configured or token invalid/tampered). `CryptoUnavailable(DomainError, 400)`.
- settings: `EASYBIZ_SECRET_KEY = os.environ.get("EASYBIZ_SECRET_KEY", "")`; `EASYBIZ_PLATFORM_EMAIL = {host, port, username, password, use_tls, from_addr}` read from `EASYBIZ_EMAIL_*` env (all optional; empty = platform email unconfigured).
- `pyproject.toml`: add `cryptography`.

- [ ] Step 1: Failing test `tests/test_crypto.py` — with a generated Fernet key via `override_settings(EASYBIZ_SECRET_KEY=<key>)`: `encrypt`→`decrypt` round-trips; ciphertext != plaintext; `decrypt("garbage")` is None; without a key `is_configured()` is False and `encrypt(...)` raises `CryptoUnavailable`.
- [ ] Step 2: Run → FAIL (module missing). `uv run pytest tests/test_crypto.py -v`
- [ ] Step 3: `uv add cryptography` (background; it times out in foreground). Implement `crypto.py` (Fernet from the key; guard empty key) + settings vars.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: fernet crypto helper + platform email settings`.

## Task 2: `notif_channel_config` + config service + management API

**Files:** `easybiz/core/notifications/models.py` (+migration), `config_service.py` (or extend `commands.py`/`queries.py`), `api.py`, `schemas.py`; Modify `easybiz/core/kernel/core_permissions.py`; Test `tests/test_notif_channel_config.py`

**Interfaces:**
- Consumes: Task 1 `crypto`.
- Produces: `ChannelConfig` model (`db_table="notif_channel_config"`): `channel` (CharField unique), `is_enabled` (bool), `config` (JSON, non-secret: host/port/use_tls/from_addr/username), `secret_enc` (TextField blank — encrypted password/token), `updated_at`. Commands: `set_channel_config(channel, *, is_enabled, config, secret: str | None)` (encrypts secret via `crypto.encrypt`; if `secret` given but `not crypto.is_configured()` → `CryptoUnavailable`); `channel_secret(channel) -> str | None` (internal, decrypts). Queries: `list_channel_configs()` → list of `{channel, is_enabled, config, secret_configured: bool}` (NO secret value); `enabled_channel_keys() -> set[str]`. New permission `("core.notification.manage", "Configure notification channels and templates")` in `CORE_PERMISSIONS`. API (auth=`perm("core.notification.manage")`): `GET /api/core/notifications/channels`, `PUT /api/core/notifications/channels/{channel}` (body: is_enabled, config, optional secret — write-only).

- [ ] Step 1: Failing tests — set config with a secret (crypto configured) → stored `secret_enc` != the plaintext secret and `channel_secret()` decrypts back; `GET /channels` returns `secret_configured: true` and no secret value; `PUT` without `core.notification.manage` → 403; `enabled_channel_keys()` reflects `is_enabled`; setting a secret with no `EASYBIZ_SECRET_KEY` → 400.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement model (+`makemigrations notifications`), commands/queries, schemas, API (mount on the existing notifications router), permission.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: per-tenant notification channel config with encrypted secrets`.

## Task 3: `notif_delivery` + route `notify()` through deliveries

**Files:** `models.py` (+migration), `enums.py`, `service.py` (`notify`); Test `tests/test_notify_deliveries.py`

**Interfaces:**
- Consumes: Task 2 `enabled_channel_keys`; Slice 1 kind registry, `Notification`.
- Produces: `DeliveryStatus(StrEnum)` = pending/scheduled/sent/failed/dead. `Delivery` model (`db_table="notif_delivery"`): `id` UUID, `notification_id` (UUIDField null — in-app link / null for system), `channel`, `target` (str), `status`, `attempts` (int 0), `next_attempt_at` (default now), `scheduled_for` (null), `last_error` (TextField blank), `payload` (JSON: `{subject, body, data}`), `created_at`, `sent_at` (null). Index `(status, next_attempt_at)`. `notify(user_ids, kind, context=None, *, link="", schedule_at=None)`: effective channels = `kind.default_channels ∩ kind.allowed_channels ∩ (``{"in_app"}`` ∪ enabled_channel_keys())`; for `in_app` create `Notification` (as Slice 1); for each async channel create a `Delivery` (`status=scheduled` if `schedule_at` else `pending`, `scheduled_for=schedule_at`, `target=_target_for(channel, user_id)`, `payload` = rendered subject/body+data). `_target_for("email", uid)` = that user's email (`User.objects.get`).

- [ ] Step 1: Failing tests — with email enabled (Task 2) + a user with an email: `notify([uid], "test.multi", ...)` (register a kind with `allowed/default` = {in_app, email}) creates 1 `Notification` + 1 pending email `Delivery` with `target == user.email` and rendered `payload`; with email **disabled** → no email delivery; `schedule_at=<future>` → delivery `status=scheduled`, `scheduled_for` set; in-app still created.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement enums, model (+migration), `notify()` changes.
- [ ] Step 4: Run → PASS (plus Slice 1 `tests/test_notify_inapp.py` still green).
- [ ] Step 5: Commit `feat: notif_delivery ledger + route notify() to async channels`.

## Task 4: `EmailChannel` + `LogChannel` + `send_system`

**Files:** `channels.py`, `providers.py`, `service.py` (`send_system`); Test `tests/test_email_channel.py`

**Interfaces:**
- Consumes: Task 2 `channel_secret`/config; Task 1 platform email settings; `NotificationChannel` contract.
- Produces: `EmailChannel` (`key="email"`): `deliver(target, subject, body, data)` builds `django.core.mail.get_connection(host=…, port=…, username=…, password=channel_secret("email"), use_tls=…)` from the tenant's `email` config and sends an `EmailMultiAlternatives(subject, body, from, [target], connection=…)`; returns `DeliveryResult(ok=True)` or `DeliveryResult(ok=False, error=…)` (incl. "email not configured" when disabled/unconfigured). `LogChannel` (`key="log"`): logs the rendered message, `DeliveryResult(ok=True)` — the pluggability example. Register both at `core.notification_channels`. `send_system(address: str, kind: str, context: dict) -> DeliveryResult`: renders the kind and sends via the **platform** email config (env) directly (no tenant config, no delivery row) — for bootstrap/operator sends.

- [ ] Step 1: Failing tests (`override_settings(EMAIL_BACKEND=locmem)`) — configure the tenant `email` channel (Task 2), `EmailChannel().deliver(target="x@y.z", subject="S", body="B", data={})` → `ok` and `mail.outbox` has one message to `x@y.z` with subject S; disabled email → `ok=False`, outbox empty; `LogChannel().deliver(...)` → ok; `send_system("x@y.z", "core.role_changed", {})` with platform email configured → outbox has one message.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement channels + `send_system`; register providers.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: email + log channels + send_system (platform email)`.

## Task 5: `run_notifications` worker

**Files:** `service.py` (`process_due_deliveries`), `management/commands/run_notifications.py`; Test `tests/test_run_notifications.py`

**Interfaces:**
- Consumes: Task 3 `Delivery`; Task 4 channels via `extensions.contributors("core.notification_channels")`.
- Produces: `process_due_deliveries(limit=100, now=None) -> Counter` (current schema): `select_for_update(skip_locked)` over deliveries where `status in {pending, scheduled}` and `next_attempt_at <= now` and (`scheduled_for is null or scheduled_for <= now`); per delivery in a savepoint resolve the channel by `.key`, call `deliver(target, **payload)`; ok → `status=sent, sent_at=now`; fail → `attempts += 1`, `last_error`, exp-backoff `next_attempt_at` (cap 3600s), `status=dead` after `EASYBIZ_NOTIF_MAX_ATTEMPTS` (env, default 5); unknown channel → dead. Command `run_notifications` (mirror `run_dispatcher`: `--once`/`--interval`, per-tenant `schema_context`, per-tenant try/except isolation).

- [ ] Step 1: Failing tests (locmem) — a pending email delivery → `process_due_deliveries()` → `status=sent`, outbox has it; a delivery whose channel returns `ok=False` → `attempts=1`, `next_attempt_at` advanced, still not sent; after `MAX_ATTEMPTS` → `dead`; a `scheduled` delivery with future `scheduled_for` → untouched; re-running does not re-send a `sent` row.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `process_due_deliveries` + the command.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: run_notifications delivery worker (retries, backoff, scheduling)`.

## Task 6: Local dev config (.env.example + compose mail)

**Files:** Modify `.env.example`, `docker-compose.yml`; Test: none (config/doc).

- [ ] Step 1: Add `EASYBIZ_SECRET_KEY` (with a note to generate via `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`) and `EASYBIZ_EMAIL_*` (host/port/user/password/use_tls/from) to `.env.example`. Add a `mailhog` service to `docker-compose.yml` (ports 1025/8025) for local SMTP capture, documented as optional.
- [ ] Step 2: `docker compose config` parses (sanity). Commit `chore: local dev config for notifications email + secret key`.

---

## Self-review

- **Spec coverage (Slice 2):** `notif_delivery` ✓ (T3), email channel ✓ (T4), per-tenant config + encrypted secrets ✓ (T1/T2), worker + retries + scheduling ✓ (T5), platform email/`send_system` ✓ (T4), `LogChannel` pluggability example ✓ (T4). Deferred (noted): the channel-config **admin UI** (API is sufficient for this slice; UI folds into the Slice 3 settings work). Preferences/templates/digests/auth-wiring are Slices 3–5.
- **Type consistency:** `enabled_channel_keys()` (T2) consumed by `notify()` (T3); `channel_secret()` (T2) by `EmailChannel` (T4); `Delivery.payload` shape `{subject, body, data}` written in T3, read by the worker/channels in T4/T5; `DeliveryResult` (Slice 1 contract) returned by all channels.
- **Review Focus → tests:** secret-at-rest (T2), no-key-disabled (T1/T2), per-tenant isolation (T2/T5), worker resilience + no-resend + DEAD (T5), scheduling boundary (T5), perm gate (T2). All pinned.
- **Security review** before the PR (secrets + management endpoints) — not optional.
