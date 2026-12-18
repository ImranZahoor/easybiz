# Rich HTML Email (F9 Slice 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Notification templates can carry an optional HTML body; emails send multipart (HTML alternative + text fallback).

**Architecture:** `NotificationTemplate` gains `html_body`. `render_for` returns `(subject, body, html)` where `html` is the rendered override or `""`. The channel `deliver` contract widens with `html: str = ""`; `EmailChannel` attaches it as a `text/html` alternative when non-empty; other channels ignore it. The async path threads HTML through `payload["html"]`. Admin API + FE expose `html_body` (email channel only).

**Tech Stack:** Django 6.1, django-ninja, django-tenants, PostgreSQL; React 18 + TS + orval client.

**Spec:** `docs/superpowers/specs/2026-12-18-notifications-enhancements-design.md` (Feature 4 + Builder-check addendum).

## Global Constraints

- HTML is **override-only**: kinds carry no HTML default; `render_for` yields `""` for HTML absent an override.
- `send_system` (platform/public schema) renders code defaults only — no tenant `html_body`; it stays text-only.
- House style: no module docstrings, terse one-line docstrings, MINIMAL inline comments.
- Backend tests on real PostgreSQL (no sqlite/mocks).
- `render_for`'s return widens from a 2-tuple to a 3-tuple — every call site and existing test that unpacks it must update.

## Review Focus

- **Template with HTML but recipient on a non-email channel:** `payload["html"]` is set but in_app/log/webhook `deliver` must ignore it (no crash, no leakage into the in-app row). Pinned in Task 2.
- **Digest email (coalesced rows):** the digest body is synthesized from many rows; it has no single HTML — digest `deliver` passes `html=""` (text only). Pinned in Task 2.
- **Override HTML present but blank text body:** email still sends; text part may be empty but the HTML alternative renders. Pinned in Task 2.
- **Old delivery rows without `payload["html"]`:** worker must default via `payload.get("html", "")` — a pre-upgrade queued row must not `KeyError`. Pinned in Task 2.
- **HTML field offered for non-email channels in the admin:** FE shows the HTML editor only for `channel === 'email'`; API accepts `html_body` for any channel but it's inert off-email. Pinned in Task 4.

---

## Task 1: Template `html_body` + `render_for` 3-tuple

**Files:**
- Modify: `easybiz/core/notifications/models.py` (NotificationTemplate)
- Create: `easybiz/core/notifications/migrations/0008_notificationtemplate_html_body.py`
- Modify: `easybiz/core/notifications/service.py` (`render_for`, `notify`, `_enqueue_webhooks`)
- Test: `tests/test_notif_templates.py` (extend), `tests/test_notifications_html.py` (new)

**Interfaces:**
- Produces: `render_for(kind, channel, context) -> tuple[str, str, str]` = `(subject, body, html)`; `html` is the rendered `override.html_body` when an override with a non-empty `html_body` exists, else `""`.
- Produces: `notify()` stores `payload={"subject", "body", "html", "data"}` on each `Delivery` (html = rendered email-channel HTML override, else `""`).
- Consumes: `NotificationTemplate` (adds `html_body = TextField(blank=True, default="")`).

- [ ] **Step 1: Write failing tests**

In `tests/test_notif_templates.py`, update the two existing `render_for` unpacks to 3-tuples and add:
```python
def test_render_for_html_empty_without_override(synced, db_tenant):
    with db_tenant():
        subject, body, html = service.render_for("core.role_changed", "email", {})
        assert html == ""

def test_render_for_html_from_override(synced, db_tenant):
    with db_tenant():
        commands.set_template("core.role_changed", "email", "S", "text {{ who }}", html_body="<b>{{ who }}</b>")
        _, _, html = service.render_for("core.role_changed", "email", {"who": "Sam"})
        assert html == "<b>Sam</b>"
```
In `tests/test_notifications_html.py` (new):
```python
def test_notify_stores_html_in_payload(synced, provision):
    tenant = provision(slug="html1")
    with tenant_context(tenant):
        commands.set_channel_config("email", is_enabled=True,
            config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw")
        commands.set_template("core.role_changed", "email", "S", "t", html_body="<i>{{ role }}</i>")
        u, _ = _user_with_email_pref(tenant, "a@html1.test")   # user whose effective channels include email
        notify([u.id], "core.role_changed", {"role": "X"})
        d = Delivery.objects.get(channel="email")
        assert d.payload["html"] == "<i>X</i>"
```
(The test fixture needs a user with email in effective channels; set a `*` preference including `email` or rely on kind default — mirror `tests/test_notifications_api.py` helpers.)

- [ ] **Step 2: Run → FAIL** (`render_for` returns 2-tuple; `html_body` unknown kwarg). Run: `uv run pytest tests/test_notif_templates.py tests/test_notifications_html.py -q`

- [ ] **Step 3: Implement**
  - `NotificationTemplate.html_body = models.TextField(blank=True, default="")`; `makemigrations core_notifications` (expect `0008_notificationtemplate_html_body`).
  - `render_for`: return 3-tuple; override branch renders `override.html_body` (→ `""` when blank); default branch returns `""` for html.
  - `notify`: `rendered[ch]` is now a 3-tuple; unpack `title, body, _` for in_app and `subject, body, html` for async channels; set `payload["html"] = html` (only the `email` channel yields non-empty; others get `""`).
  - `_enqueue_webhooks`: unpack 3-tuple (`subject, body, _`); payload unchanged (webhooks are JSON, no html).

- [ ] **Step 4: Run → PASS.** Run: `uv run pytest tests/test_notif_templates.py tests/test_notifications_html.py -q`

- [ ] **Step 5: Commit** `feat: notification template html_body + render_for returns html`

---

## Task 2: Channel `deliver(html="")` + multipart email + worker/send_tenant threading

**Files:**
- Modify: `easybiz/core/contracts.py` (NotificationChannel Protocol)
- Modify: `easybiz/core/notifications/channels.py` (InApp/Email/Log/Webhook `deliver`)
- Modify: `easybiz/core/notifications/service.py` (`send_tenant`, `_process_one`, digest `deliver` call)
- Test: `tests/test_notifications_html.py` (extend), `tests/test_send_tenant.py` (extend)

**Interfaces:**
- Consumes: `render_for` 3-tuple + `payload["html"]` (Task 1).
- Produces: `NotificationChannel.deliver(self, *, target, subject, body, data, html: str = "")`. All providers accept `html`; only `EmailChannel` uses it (`attach_alternative(html, "text/html")` when non-empty). `_process_one` passes `html=payload.get("html", "")`; digest passes `html=""`; `send_tenant` renders the 3-tuple and passes `html=`.

- [ ] **Step 1: Write failing tests**
```python
def test_email_channel_attaches_html_alternative(synced, provision):
    tenant = provision(slug="html2")
    with tenant_context(tenant):
        commands.set_channel_config("email", is_enabled=True,
            config={"host": "smtp", "port": 25, "from_addr": "a@b.c"}, secret="pw")
        mail.outbox = []
        EmailChannel().deliver(target="x@y.z", subject="S", body="plain", data={}, html="<b>hi</b>")
        assert mail.outbox[0].alternatives == [("<b>hi</b>", "text/html")]

def test_email_channel_no_html_no_alternative(synced, provision):
    # html="" → no attach_alternative; alternatives empty
    ...

def test_worker_sends_html_from_payload(synced, provision):
    # enqueue a Delivery with payload["html"] set, process_due_deliveries, assert outbox alternatives
    ...
```
In `tests/test_send_tenant.py`:
```python
def test_send_tenant_sends_html_when_template_has_html(synced, provision):
    # set_template(..., "email", ..., html_body="<b>{{ url }}</b>"); send_tenant; assert alternatives non-empty
    ...
```

- [ ] **Step 2: Run → FAIL** (`deliver` rejects `html` kwarg). Run: `uv run pytest tests/test_notifications_html.py tests/test_send_tenant.py -q`

- [ ] **Step 3: Implement**
  - `contracts.py`: `def deliver(self, *, target: str, subject: str, body: str, data: dict, html: str = "") -> DeliveryResult: ...`
  - `channels.py`: add `html: str = ""` to every provider's `deliver`. `EmailChannel`: build `msg = EmailMultiAlternatives(subject, body, from_addr, [target], connection=connection)`, `if html: msg.attach_alternative(html, "text/html")`, `msg.send()`. InApp/Log/Webhook ignore `html`.
  - `service.py`: `send_tenant` → `subject, body, html = render_for(kind, "email", context)`; `channel.deliver(..., html=html)`. `_process_one` → `html=payload.get("html", "")`. Digest `deliver` call → `html=""`.

- [ ] **Step 4: Run → PASS**, plus regression: `uv run pytest tests/test_send_tenant.py tests/test_notifications.py tests/test_notif_worker.py tests/test_notif_digest.py tests/test_notif_webhooks_api.py -q` (whichever exist).

- [ ] **Step 5: Commit** `feat: multipart HTML email delivery + html threading through worker/send_tenant`

---

## Task 3: Template admin — `html_body` in commands, catalog, schemas, API

**Files:**
- Modify: `easybiz/core/notifications/commands.py` (`set_template`)
- Modify: `easybiz/core/notifications/queries.py` (`template_catalog`)
- Modify: `easybiz/core/notifications/schemas.py` (`TemplateOut`, `TemplateIn`)
- Modify: `easybiz/core/notifications/api.py` (`set_template` endpoint)
- Test: `tests/test_notif_templates.py` + `tests/test_notif_templates_api.py` (extend)

**Interfaces:**
- Consumes: `NotificationTemplate.html_body` (Task 1).
- Produces: `set_template(kind, channel, subject, body, html_body: str = "")`; `template_catalog()` rows gain `"html_body"` (override's, else `""`); `TemplateOut.html_body: str`, `TemplateIn.html_body: str = ""`; `PUT /templates/{kind}/{channel}` persists `html_body`.

- [ ] **Step 1: Write failing tests**
```python
def test_set_template_persists_html_body(synced, db_tenant):
    with db_tenant():
        commands.set_template("core.role_changed", "email", "S", "b", html_body="<b>x</b>")
        assert get_template("core.role_changed", "email").html_body == "<b>x</b>"

def test_template_catalog_includes_html_body(synced, db_tenant): ...   # default row → "" ; override → its html

def test_set_template_api_accepts_html_body(synced, provision):
    # PUT with {"subject","body","html_body"} → 200 and TemplateOut.html_body echoes it
    ...
```

- [ ] **Step 2: Run → FAIL.** Run: `uv run pytest tests/test_notif_templates.py tests/test_notif_templates_api.py -q`

- [ ] **Step 3: Implement**
  - `commands.set_template`: add `html_body: str = ""`; `defaults={"subject": subject, "body": body, "html_body": html_body}`.
  - `queries.template_catalog`: add `"html_body": override.html_body if override else ""`.
  - `schemas`: `TemplateOut` += `html_body: str`; `TemplateIn` += `html_body: str = ""`.
  - `api.set_template`: `commands.set_template(kind, channel, data.subject, data.body, data.html_body)`.

- [ ] **Step 4: Run → PASS.** Run: `uv run pytest tests/test_notif_templates.py tests/test_notif_templates_api.py -q`

- [ ] **Step 5: Commit** `feat: template admin API carries html_body`

---

## Task 4: Frontend template editor HTML field (email only) + client regen

**Files:**
- Modify: `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.tsx`
- Modify: `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.test.tsx` (extend)
- Regenerate: `@easybiz/api-client` (orval) — `TemplateOut`/`TemplateIn` gain `html_body`

**Interfaces:**
- Consumes: `TemplateOut.html_body`, `TemplateIn.html_body` (Task 3) via regenerated hooks.
- Produces: the Templates card renders an "HTML body" `TextArea` **only when `t.channel === 'email'`**; `saveTemplate` sends `{ subject, body, html_body }`.

- [ ] **Step 1: Write failing test** — in `NotificationsAdmin.test.tsx`, mock templates including an `email` row and an `in_app` row; assert the HTML-body field renders for the email row and NOT for the in_app row, and that saving the email row calls the mutation with `html_body`.

- [ ] **Step 2: Run → FAIL.** Run (from `frontend/`): `bun run test NotificationsAdmin`

- [ ] **Step 3: Implement**
  - Regenerate the API client so `TemplateOut`/`TemplateIn` include `html_body` (run the repo's orval regen; see `frontend` scripts).
  - `edits` state value type → `{ subject: string; body: string; html_body: string }`; `templateValue` defaults `html_body` from `t.html_body ?? ''`.
  - In the Templates card, after the Body field, render `{t.channel === 'email' && (<Field label="HTML body (optional)"><TextArea …/></Field>)}` bound to `value.html_body`.
  - `saveTemplate` passes `{ subject, body, html_body }` (html_body omitted/`''` for non-email is harmless).

- [ ] **Step 4: Run → PASS**, plus typecheck/build: `bun run build` (or the repo's check script) green.

- [ ] **Step 5: Commit** `feat: HTML body editor for email templates`

---

## Self-review

- **Spec coverage (F4):** `html_body` field + migration ✓ (T1); `render_for` 3-tuple + all call sites ✓ (T1); `EmailMultiAlternatives.attach_alternative` ✓ (T2); async path `payload.html` + widened `deliver` ✓ (T1/T2); `send_system` stays text-only ✓ (unchanged, noted); admin API `html_body` ✓ (T3); FE field per (kind, channel) ✓ (T4).
- **Type consistency:** `render_for -> (str, str, str)` (T1) consumed by `notify`/`_enqueue_webhooks`/`send_tenant`; `deliver(..., html="")` (T2) matches contract + all providers + both worker call sites; `set_template(..., html_body="")` (T3) matches `commands` + `api`; `TemplateOut/In.html_body` (T3) matches FE (T4).
- **Review Focus → tests:** non-email ignores html (T2 providers), digest html="" (T2), blank text + html (T2), old payload `.get("html","")` (T2 worker), FE email-only field (T4). Pinned.
- **Proportion:** 4 tasks, each an independently testable layer; no security-sensitive surface (no new auth/secret paths) → final whole-branch review on most-capable model, no separate security review needed.
