# Notifications (F9) — Design

**Status:** draft-for-approval
**Date:** 2026-12-17
**Spec:** `ERP-CORE-SPEC.md` §F9 (`:1006-1015`), roadmap `:785` (F9, dep F11), email config `:1447`; related F13 auth (`:1045`), F12 i18n (`:1031`).

## Intent & why

Every module and the auth flows need to tell people things happened — leave approved, payroll run ready, invite sent, password reset requested. Today the bell panel is **faked client-side** (derived from audit/summary aggregates), there is **no notification store**, and there is **zero email anywhere** in the codebase, which blocks F13 (invites/reset) and will block Payroll. We're building the real thing now, ahead of Payroll, so Payroll's rules can assume notifications exist.

It must be a **core platform service** (`easybiz.core.notifications`), not a business module — producers emit domain events; this service consumes them, renders templates, and delivers over **pluggable channels** chosen by configuration, not code.

## Goals

- **Pluggable channels, config not code.** Adding a channel (SMS, WhatsApp, Slack, …) = write one provider class + configure it; no change to the notifications core. Modeled on the F10 Files pattern (env/config-selected backend behind one resolver) + the extension-point mechanism (many providers fan out).
- **Multiple channels at once**, routed per notification *kind*: e.g. in-app for most things; email (forced) for auth/security.
- **v1 ships in-app + email** fully working, plus the framework + one example provider proving pluggability. SMS/WhatsApp/webhook are later provider classes with no core change.
- **Per-tenant channel configuration + credentials** — each tenant sends through its own SMTP/provider, configured via settings; secrets encrypted at rest.
- **Templates** for email (and any text channel): per-tenant, Django-template syntax, seeded defaults, locale fallback.
- **Tenant isolation** — all `notif_*` tables are per-tenant (TENANT_APPS).
- **Scheduling** — a notification can be sent now or at/after a time.
- **Digests** — coalesce multiple similar notifications into one message per user/kind/window.
- **Clean public API** accepting a *kind*, *context data*, and *recipients*: `notify(user_ids, kind, context, *, schedule_at=None)`.
- **Auth wiring** — connect the existing invite flow to email and build the missing password forgot/reset (+ email verification) endpoints, so auth emails work end-to-end.
- **Unblock the frontend bell** — replace the faked bell + the cosmetic Account→Notifications settings with the real backend.

## Non-goals

- Not a general job scheduler (spec's F11). We build a **focused per-tenant polling worker** for notification delivery/retries/scheduling/digests, reusing the `run_dispatcher` pattern — nothing broader.
- No SMS/WhatsApp/Slack *integration* in v1 (framework + stub only); no real third-party provider account needed yet.
- No outbound webhook channel in v1 (it stays a documented later provider; the spec's webhook tables/CRUD are deferred).
- No full i18n (F12) — locale is supported with default-locale fallback, but we don't build the translation catalog system.
- No marketing/bulk-campaign features; this is transactional/operational notification only.

## Anti-goals (failure even if it "works")

- A channel that requires touching the notifications core to add → defeats the whole point.
- Plaintext provider secrets at rest, or one tenant's config/credentials visible to another.
- Auth/security notifications a user can silence (lockout/reset must always reach them).
- Lost or double-sent notifications — delivery must be at-least-once with idempotent, recorded attempts.
- A delivery failure on one channel/tenant that blocks others (must isolate, like the event dispatcher).

## Constraints / foundations we build on

- **Events/outbox (M5)** `easybiz/core/events` — producers `publish(name, payload, producer, version)`; the service subscribes via `@subscribe` handlers in `handlers.py` (declared in manifest `subscribes`). At-least-once + `InboxProcessed` idempotency ledger.
- **Extension points** `easybiz/core/kernel/extensions.py` — `register(point, impl, module_id)` / `contributors(point)` (many providers, host decides how to combine). Channels register at `core.notification_channels`.
- **Capability/contract** `Protocol`s in `easybiz/core/contracts.py` — add `NotificationChannel`.
- **F10 Files config pattern** `config/settings.py` — env-selected backend + one resolver + reserved per-tenant seam. Mirror for channel selection/config.
- **Per-tenant settings** `easybiz/core/settings` (TENANT_APPS) is a typed KV store; channel config uses its **own** `notif_channel_config` table (a KV row is no place for an encrypted secret blob), not the settings app.
- **Worker pattern** `core/kernel/management/commands/run_dispatcher.py` — per-tenant polling loop with isolation; the delivery worker copies it.
- House conventions: `queries.py`/`commands.py`/thin `api.py`, `DomainError`, `StrEnum` enums, DTO `.of()`, per-tenant TENANT_APPS tables, tests on real Postgres.

## Architecture (one flow)

```
producer.publish("hr.leave.approved", {...})
        │  (outbox → dispatcher)
        ▼
notifications handler  @subscribe("hr.leave.approved")
        │  maps event → kind + recipients + context
        ▼
notify(user_ids, kind, context, schedule_at=None)
        │  for each recipient:
        │    • resolve effective channels (see Routing: user prefs/opt-out,
        │      kind defaults/mandatory, tenant on/off)
        │    • if in-app ∈ effective: create the notif_notification row (the bell item)
        │    • create a notif_delivery row per effective channel  [pending|scheduled]
        │    • no effective channels ⇒ nothing created (user opted out / tenant disabled)
        ▼
run_notifications worker (per-tenant polling)
        │  picks due deliveries (skip_locked), groups digest-eligible ones,
        │  renders template (kind, locale, channel), calls the channel provider,
        │  records status/attempts/last_error, retries w/ backoff, DEAD after N
        ▼
NotificationChannel provider  (in-app | email | …)  ← extensions.contributors("core.notification_channels")
```

`notify()` is also callable directly (not only via events) for synchronous producers. A lower-level `send_system(address, kind, context)` exists for **auth flows** where the target is an email address for a user who may not yet have a usable login (invite/reset).

## Data model (`notif_*`, TENANT_APPS)

- `notif_notification` — `id, user_id, kind, title, body, link, data(JSON), created_at, read_at`. The in-app store + the source the bell reads.
- `notif_delivery` — `id, notification_id(null for system/auth sends), channel, target, status(pending|scheduled|sent|failed|dead|suppressed), attempts, next_attempt_at, scheduled_for, digest_key(null), last_error, payload(JSON), created_at, sent_at`. The delivery ledger (retries, scheduling, digest grouping).
- `notif_preference` — `user_id, kind, channels(JSON)` — per-user channel selection; `kind="*"` is the user-level default, specific kinds are overrides (mandatory channels not suppressible).
- `notif_template` — `kind, locale, channel, subject, body` (Django template syntax). Per-tenant; seeded defaults on module enable; default-locale fallback.
- `notif_channel_config` — `channel, is_enabled, config(JSON non-secret), secret(encrypted blob), updated_at` — **per-tenant** channel settings/credentials.

Kinds themselves are **code-declared** (a `NotificationKind` registry: `key, title_template, default_channels, mandatory, digestable`) — core kinds in the notifications module, module kinds declared in each module's manifest/handlers (declarative, per spec "subscribe events to templates in the manifest"). The registry validates that a referenced kind exists.

## Channels (pluggable)

`NotificationChannel` Protocol (in `core/contracts.py`):
```
class NotificationChannel(Protocol):
    key: str                      # "in_app", "email", "sms", …
    def deliver(self, *, target: str, subject: str, body: str,
                data: dict, config: ChannelConfig) -> DeliveryResult: ...
```
- Providers register in a `providers.py` via `extensions.register("core.notification_channels", InAppChannel(), "core")`. The host resolves the set via `contributors(...)`, keyed by `.key`. **Kernel change required (my call):** `extensions.contributors()` today filters by `state.is_enabled(tenant, module_id)` and sorts by `load_order().index(module_id)` — neither of which includes `"core"`, so a core contributor is dropped/raises. We make `"core"` a first-class contributor: always-enabled and stable-ordered first. One small, well-tested kernel tweak; keeps **all** channels (core + module-contributed) on one resolution path. (Security-review the kernel change.)
- **Core apps aren't auto-imported.** The kernel's `import_module_code()` only imports `handlers.py`/`providers.py` for *registry modules*. The notifications core app imports its own `handlers`/`providers` from `AppConfig.ready()`. (So "declared in manifest `subscribes`" does not apply to this core app — core `@subscribe` handlers are legitimate without a manifest.)
- **v1 providers:** `InAppChannel` (no external I/O — `notify()` already created the `notif_notification` row; the channel/delivery just marks it delivered, no duplicate write) and `EmailChannel` (builds a Django email connection from the tenant's `notif_channel_config` — `get_connection(host, port, username, password, use_tls)` + `EmailMultiAlternatives`). Plus a trivial **`LogChannel`** example (writes rendered output to logs) to prove "add a class + config, no core change" without an external account.
- Later (no core change): `WebhookChannel` (HMAC-signed), `SmsChannel`/`WhatsAppChannel` (provider SDK).

### Config scopes: platform-owned vs per-tenant
Two distinct email configs, **no fallback between them**:

- **Platform email config** — env-level (`EASYBIZ_EMAIL_*`), owned by us. Used **only** for *platform-scoped / bootstrap* sends: platform-operator invites (which run in the **public schema**, where no tenant `notif_*` tables or tenant config exist) and the **first tenant-owner invite** minted during `provision_tenant` (tenant brand-new, no tenant config yet). These sends use the platform config directly and do not create per-tenant in-app rows.
- **Per-tenant channel config** (`notif_channel_config`, per schema) — handles **everything inside a tenant**: user invites within the tenant, operational notifications, and mandatory auth emails (e.g. password reset) for tenant users. If a tenant has **not** configured email, those emails are **not sent** — there is deliberately no fallback to the platform sender. **Onboarding is responsible for collecting the tenant's email config** (an explicit dependency on the tenant-onboarding flow), so this gap is closed by process.

### Secrets at rest (my call — flag for sign-off)
`notif_channel_config.secret` holds provider credentials (SMTP password, API token). These must be **reversible** (used to authenticate when sending), so they're **encrypted at rest** with Fernet (symmetric) using a platform key from env `EASYBIZ_SECRET_KEY` (new). Adds the `cryptography` dependency. Helper `core/crypto.py` (encrypt/decrypt). If the key is absent, channels needing a secret are treated as **not configured** (disabled) rather than failing open. Config is read/written only within the tenant schema; secrets are **never** returned by any read API (write-only; responses show "configured: yes/no"). This is the main security surface → security review before the PR.

## Routing & preferences

- Kinds are a **code-level registry** (`NotificationKind`: `key, title_template, allowed_channels, default_channels, mandatory_channels, digestable`), registered at import — not a manifest key (the `Manifest` dataclass has a fixed field set; no `kinds` key, and core has no manifest anyway).
  - `allowed_channels` = channels that *make sense* for this kind (i.e. have a template) — the set a user may choose from. `default_channels` = on unless the user changes it. `mandatory_channels` = always fire, cannot be turned off (e.g. `{email}` for password-reset).
- **Per-user channel choice is first-class.** Each user picks which channel(s) they receive on — one user wants email, another in-app, another SMS. `notif_preference` supports a **user-level default** (wildcard kind `*`) plus optional **per-kind overrides**. So a user can say "SMS for everything" once, and still override "leave approvals → in-app only".
- **User opt-out is honored — if a user turns it off, we don't send.** A user may select **no channels** for a kind (or set their user-level default to none) → that kind isn't delivered to them. The *only* exception is `mandatory_channels` (e.g. password-reset email), which the user can't remove.
- **Per-tenant channel on/off is the hard outer gate.** A tenant admin can switch any channel on/off tenant-wide via `notif_channel_config.is_enabled` (under `core.notification.manage`). A disabled channel is removed from **everyone's** effective set regardless of user preference — and it bounds mandatory channels too (if a tenant disables email entirely, even a mandatory email won't send; onboarding keeps email enabled for auth, same responsibility as configuring it).
- **Effective channels** for `(user, kind)` — tenant gate is outermost, user opt-out respected except mandatory:
  `base = (per-kind pref ?? user-default pref ?? kind.default_channels) ∪ kind.mandatory_channels`
  `effective = base ∩ kind.allowed_channels ∩ tenant-enabled-channels`
  (So: `base` is empty ⇒ nothing sent, unless mandatory; and a tenant-disabled channel drops out even if mandatory.) In-app is always in `allowed_channels` for non-system kinds so the bell is complete.
- **Mandatory caveat:** a `mandatory_channels={email}` kind still needs the **tenant** to have configured email (no platform fallback, per Config scopes). An unconfigured tenant yields no email for a reset — accepted because onboarding collects the tenant's email config. (The in-app copy is always created regardless.)
- `GET/PUT /api/core/notifications/preferences` — a per-user default channel set + a per-kind matrix (kind × channel), mandatory cells shown locked, channels limited to each kind's `allowed_channels` ∩ tenant-enabled.

## Templates

- Rendered per (kind, channel, locale) with Django templating over the `context`/`data`. Subject + body. **Defaults are code constants** (the `CORE_SETTINGS` pattern), with optional per-tenant **override rows** in `notif_template` — not seeded rows via `_seed_module_defaults` (that hook fires only on *module*-enable for registry modules; a core app has no manifest and no module-enable event, and there's no core per-tenant seed hook). Missing locale → default-locale fallback. In-app uses `title_template`/body; email uses subject+body (HTML optional later).

## Scheduling & digests

- **Timing type (immediate | scheduled).** `notify()` takes a timing: **immediate** (default) or **scheduled** via `schedule_at`. Immediate = acted on at the next worker poll (seconds); scheduled sets `notif_delivery.scheduled_for` and the worker only picks deliveries that are due. (Recurring schedules are a future upgrade, not v1.)
- **In-app timing:** for an **immediate** notification the `notif_notification` row is created right away by `notify()` (visible on the next bell poll, no worker needed). For a **scheduled** notification the in-app row is **created by the worker when due** — so a scheduled item doesn't show in the bell before its `scheduled_for`.
- **Digests apply to email/SMS only — in-app stays per-item.** The bell is already a scannable list, so collapsing items there hurts more than it helps; in-app always shows individual notifications. Digesting coalesces *outbound messages* (email/SMS) to spare inboxes.
- **Digest mechanics:** per-user, per-kind cadence preference (`immediate | hourly | daily`). Non-immediate, `digestable` kinds on a digestable channel are stamped with `digest_key = (user, kind, channel, window)` and held; the worker, at window close, coalesces all pending deliveries sharing a `digest_key` into **one** rendered message ("3 leave requests need you") and marks them sent.
- **Worker:** `core/kernel/management/commands/run_notifications.py` — per-tenant polling (mirrors `run_dispatcher`): due individual deliveries + closed digest windows + due scheduled in-app rows; per-delivery savepoint; exp-backoff retry; `DEAD` after `EASYBIZ_NOTIF_MAX_ATTEMPTS`; per-tenant/per-delivery isolation.

## Public API

- Python: `notifications.notify(user_ids, kind, context, *, schedule_at=None, link=None)`; `notifications.send_system(address, kind, context)` (auth); channel registration via extension point.
- REST (`/api/core/notifications`, thin handlers): `GET /` (paginated, keyset — reuse `core/api/paging.py`), `POST /{id}/read`, `POST /read-all`, `GET/PUT /preferences`, and channel config under a new `core.notification.manage` permission: `GET/PUT /channels` (secrets write-only), `GET/PUT /templates`.

## Auth wiring (chosen scope)

- **Platform-scoped (platform email config):** platform-operator invites (`platform_api`, public schema) and the **first tenant-owner invite** (minted in `provision_tenant`) send via the platform `EASYBIZ_EMAIL_*` config.
- **Tenant-scoped (tenant email config):** wire the existing in-tenant invite flow (`core/users/invites.py`, `POST /core/users`) to send the invite URL by **email** (`send_system`) using the tenant's config, instead of only returning it in the response. If the tenant hasn't configured email, it falls back to returning the URL (no silent loss).
- Build the missing **password forgot/reset** (`POST /auth/password/forgot` → emails a reset token; `POST /auth/password/reset`) and **email verification** on user create — token models mirror `InviteToken` (hash-stored, TTL, single-use). These are mandatory, non-suppressible kinds (delivered via tenant email config). (This closes the F13 items that "depend on F9 email".)

## Frontend

- Replace faked `useNotifications()` with real `GET /api/core/notifications` (+ read/read-all mutations, unread count). `NotificationPanel`/bell wiring in `AppLayout` stays; data source swaps. **Freshness in v1 = polling** (React Query `refetchInterval` ~30–60s + refetch-on-focus + refetch-after-mutation) — no new transport. (Real-time push is a future upgrade; see below.)
- Make Account→Notifications real: a **per-user default channel** picker + a per-kind preferences matrix (kind × channel, mandatory locked, channels limited to each kind's allowed ∩ tenant-enabled, digest cadence) backed by `/preferences`.
- New tenant-admin settings screen for **channel config** (enable channels, enter per-tenant credentials — write-only secret fields) and **template editing**, under `core.notification.manage`.

## Security

- Per-tenant secrets encrypted at rest (Fernet, env key); secrets never read back over the API; config/secrets scoped to tenant schema. Channel-config + template endpoints gated by `core.notification.manage`; notifications list/read scoped to the caller. Auth tokens hash-stored, single-use, TTL, throttled (mirror invite/accept). Mandatory kinds non-suppressible. **Security review before the PR** (per house rule — secrets handling + auth endpoints).

## Future upgrades (explicitly out of v1, architecture leaves room)

- **Real-time in-app push** — SSE or WebSocket transport so the bell updates instantly instead of polling. Same `notif_notification` table; only the delivery-to-browser transport changes. (v1 = polling.)
- **More channels** — `WebhookChannel` (HMAC-signed, the generic "other integration"), `SmsChannel` / `WhatsAppChannel`, Slack/Teams — each a new provider class + config, no core change (the whole point of the pluggable design).
- **Recurring / cron-style schedules** — v1 does immediate + one-shot `schedule_at` only.
- **Rich email** — HTML templates/branding (v1 = text body, optional HTML alternative).
- **Full i18n (F12)** — translation catalogs; v1 does per-locale templates with default-locale fallback only.
- **Per-tenant template editing UX depth**, A/B of channels, delivery analytics/read receipts — later.

## Proposed slices (feeds the plan)

1. **Foundation + in-app, end-to-end.** `notif_*` models, kind registry, `NotificationChannel` contract + extension point, `InAppChannel`, `notify()`, events `handlers.py` for a couple of existing events, REST list/read/read-all, swap the faked bell to the real backend. (No email yet.)
2. **Delivery pipeline + email + per-tenant config + worker.** `notif_delivery`, `run_notifications` worker (retries/backoff/scheduling), `EmailChannel` + `LogChannel` example, `notif_channel_config` with encrypted secrets (`core/crypto.py`), channel-config API + admin UI.
3. **Preferences + templates.** `notif_preference`, mandatory kinds, `notif_template` + seeded defaults + rendering + locale fallback, real Account→Notifications settings + template editing UI.
4. **Digests.** cadence preference, digest coalescing in the worker.
5. **Auth wiring.** invite email, password forgot/reset + email verification endpoints + templates.

## What's left to the builder

- Exact kind catalog for v1 (which existing events map to which kinds/templates/default-channels) — derive from current producers + the auth flows; builder proposes, owner confirms in the plan.
- Digest window boundaries (fixed clock windows vs rolling) — builder picks, default fixed hourly/daily.
- Email HTML vs text-only in v1 (default: text body + optional HTML alternative later).
- Exact Fernet key management/rotation details beyond "env key; absent ⇒ secret channels disabled".
- Reuse vs extend `notif_delivery` for system/auth sends (nullable `notification_id`) — builder confirms the minimal shape.
