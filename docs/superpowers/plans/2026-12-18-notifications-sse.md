# Real-time In-App Notifications via SSE (F9 Slice 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Push new in-app notifications to the open app via Server-Sent Events, falling back to the existing polling when the stream is unavailable.

**Architecture:** A `GET /api/core/notifications/stream` endpoint returns a `StreamingHttpResponse(text/event-stream)` driven by a pure generator `build_event_stream` that emits `data:` events when the caller's `(unread_count, latest_id)` signature changes and keep-alive comments otherwise, exiting at a max lifetime well under the JWT TTL. The frontend `useNotificationStream` hook opens the stream with the bearer token over `fetch` (not `EventSource`), parses events with a pure `splitEvents`, invalidates the notification queries on each event, and reconnects on error — polling stays as the always-present fallback (fast interval when the stream is down, off when it is connected).

**Tech Stack:** Django 6.1 + django-ninja (WSGI `StreamingHttpResponse`); React 18 + TS + TanStack Query; authed `fetch` + `ReadableStream`.

**Spec:** `docs/superpowers/specs/2026-12-18-notifications-enhancements-design.md` (Feature 2 + F2 token/reconnect addendum).

## Global Constraints

- Auth over the stream uses the in-memory access token via the bearer header on a streamed `fetch` — never `EventSource`, never a token in the URL.
- Stream max lifetime is kept well under `EASYBIZ_JWT_TTL_SECONDS` (900s); on any error/401/end the hook falls back to polling and reconnects.
- WSGI/runserver holds one thread per open stream — acceptable for dev and modest scale; production ASGI/Channels is a documented follow-up, not built here.
- House style: no module docstrings, terse one-line docstrings, minimal inline comments.
- Backend tests on real PostgreSQL (no sqlite/mocks). The stream generator must be testable without real sleeping (inject sleeper/clock).

## Review Focus

- **Blocking generator in tests/dev:** `build_event_stream` must be drivable with an injected sleeper/clock so tests never real-sleep, and `max_seconds=0` yields exactly the initial event then stops. Pinned in Task 1.
- **Schema isolation during streaming:** the generator queries the caller's own notifications only (`user_id`), and runs on the request's connection/schema — it must not leak another tenant's or user's rows. Pinned in Task 1.
- **Token expiry mid-stream:** a stream that outlives the token simply ends/erro​rs; the hook must fall back to polling rather than wedge with a stale badge. Pinned in Task 2.
- **Partial-chunk parsing:** `splitEvents` must handle an event split across two network chunks and multiple events in one chunk without dropping or duplicating. Pinned in Task 2.
- **No duplicate load:** when the stream is connected, the fast polling interval is disabled (event-driven only); when disconnected, polling resumes. Pinned in Task 2.

---

## Task 1: Stream endpoint + `build_event_stream`

**Files:**
- Modify: `easybiz/core/notifications/service.py` (`build_event_stream`)
- Modify: `easybiz/core/notifications/api.py` (`stream` endpoint)
- Modify: `config/settings.py` (`EASYBIZ_NOTIF_STREAM_SECONDS`, `EASYBIZ_NOTIF_STREAM_TICK`)
- Test: `tests/test_notification_stream.py` (new)

**Interfaces:**
- Produces: `build_event_stream(user_id, *, max_seconds: int, tick_seconds: float, sleeper=time.sleep, clock=time.monotonic) -> Iterator[str]` — yields an initial `data: {"unread_count": N}\n\n`, then loops until `clock() >= start+max_seconds`, each tick `sleeper(tick_seconds)` then re-reads the signature `(unread_count, latest_notification_id)`; emits a `data:` event when it changed, else a `: ping\n\n` keep-alive.
- Produces: `GET /api/core/notifications/stream` (`auth=authenticated`) → `StreamingHttpResponse(build_event_stream(request.auth.id, ...), content_type="text/event-stream")` with `Cache-Control: no-cache` and `X-Accel-Buffering: no`.

- [ ] **Step 1: Write failing tests**
```python
def test_initial_event_has_unread_count(synced, provision):
    tenant = provision(slug="ss1")
    with tenant_context(tenant):
        u = users.create_user("a@ss1.test", tenant, password="change-me-now")
        notify([u.id], "core.role_changed", {"role": "X"})  # 1 unread
        gen = build_event_stream(u.id, max_seconds=0, tick_seconds=0)
        first = next(gen)
        assert first.startswith("data:") and '"unread_count": 1' in first
        assert list(gen) == []  # max_seconds=0 → stops after the initial event

def test_emits_on_change_else_ping(synced, provision):
    # inject a sleeper that flips state on first call; clock advances past deadline after 2 ticks
    ...  # assert one tick yields a data: event after a new notify, another yields ": ping"

def test_stream_requires_auth(synced, provision):
    provision(slug="ss2")
    r = Client().get("/api/core/notifications/stream", HTTP_HOST="ss2.localhost")
    assert r.status_code == 401

def test_stream_endpoint_streams_initial_event(synced, provision):
    # authed GET → 200, content-type text/event-stream, first streamed chunk carries unread_count
    ...  # next(iter(resp.streaming_content)) without draining the loop
```
- [ ] **Step 2: Run → FAIL.** Run: `uv run pytest tests/test_notification_stream.py -q`
- [ ] **Step 3: Implement** `build_event_stream` (signature read via `commands.unread_count` + latest `Notification` id for `user_id`) and the endpoint; add the two settings (`EASYBIZ_NOTIF_STREAM_SECONDS` default 25, `EASYBIZ_NOTIF_STREAM_TICK` default 3).
- [ ] **Step 4: Run → PASS.** Run: `uv run pytest tests/test_notification_stream.py -q`
- [ ] **Step 5: Commit** `feat: SSE notification stream endpoint`

---

## Task 2: Frontend stream hook + polling fallback

**Files:**
- Create: `frontend/apps/shell/src/routes/home/notificationStream.ts` (`splitEvents`, `useNotificationStream`)
- Modify: `frontend/apps/shell/src/routes/home/notifications.ts` (wire the hook; interval off when connected)
- Regenerate: `@easybiz/api-client` (the new `/stream` path is additive; the hook is hand-written fetch, not an orval hook)
- Test (FE): `frontend/apps/shell/src/routes/home/notificationStream.test.ts` (splitEvents)

**Interfaces:**
- Consumes: `getAccessToken` from `@easybiz/api-client`; the backend stream (Task 1).
- Produces: `splitEvents(buffer: string): { events: string[]; rest: string }` — splits an event-stream buffer on `\n\n`, returns complete `data:`-bearing event blocks and the trailing partial. `useNotificationStream(onEvent: () => void): { connected: boolean }` — opens the authed `fetch` stream, calls `onEvent` per `data:` event, sets `connected`, and on error/end sets `connected=false` and reconnects after a delay.
- Produces: `useNotifications` passes `refresh` to `useNotificationStream`; its list/unread queries use `refetchInterval: connected ? false : POLL_MS`.

- [ ] **Step 1: Write failing test** — `splitEvents`: a single complete event → one event + empty rest; two events in one buffer → both; an event split across two calls (feed partial, then the remainder) → yields it only once, with correct `rest` carry-over; a `: ping` keep-alive block is not returned as a data event.
- [ ] **Step 2: Run → FAIL.** Run (from `frontend/`): `bun run --filter @easybiz/shell test -- --run notificationStream`
- [ ] **Step 3: Implement** `splitEvents` + `useNotificationStream` (AbortController, `ReadableStream` reader, `TextDecoder`, reconnect timer, cancel on unmount); wire into `useNotifications`. Regenerate the client (expect purely additive). Keep a one-line comment noting the WSGI-thread caveat.
- [ ] **Step 4: Run → PASS**, plus `bun run --filter @easybiz/shell typecheck` green and the existing notifications/home tests still pass.
- [ ] **Step 5: Commit** `feat: useNotificationStream (SSE) with polling fallback`

---

## Self-review

- **Spec coverage (F2):** stream endpoint with `StreamingHttpResponse` + ~tick loop + keep-alive + max lifetime ✓ (T1); authed-`fetch` hook (not EventSource) that invalidates queries + polling fallback ✓ (T2); WSGI-thread caveat documented ✓ (constraint + code comment).
- **Type consistency:** `build_event_stream(user_id, *, max_seconds, tick_seconds, sleeper, clock)` (T1) matches the endpoint call; `splitEvents`/`useNotificationStream` (T2) are the only new FE symbols, consumed by `useNotifications`.
- **Review Focus → tests:** injected sleeper/clock + `max_seconds=0` (T1), own-user isolation (T1), token-expiry fallback (T2 hook design), partial-chunk parsing (T2 `splitEvents`), interval-off-when-connected (T2). Pinned.
- **Security:** stream is `auth=authenticated`, queries only `request.auth.id`'s rows; token never in URL. → final whole-branch review on the most-capable model (no secrets introduced).
- **Proportion:** 2 tasks; the pure `build_event_stream` and `splitEvents` carry the tests, keeping the environment-sensitive streaming parts thin and the generator/hook glue minimal.
