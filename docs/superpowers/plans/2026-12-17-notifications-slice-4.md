# Notifications Slice 4 — Digests

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Coalesce multiple similar outbound notifications into one message per user/kind/channel/window, driven by a per-user cadence preference (immediate | hourly | daily). In-app stays per-item (Slice 1); digests apply to async channels (email/SMS) only.

**Architecture:** A `digestable` kind delivered to a user whose cadence for it is non-immediate is enqueued as a `notif_delivery` stamped with a `digest_key = user:kind:channel:window` and held until the window closes (`scheduled_for`). The worker, after its per-item pass, groups due deliveries by `digest_key`, renders one combined message from their payloads, sends it once, and marks the whole group sent.

**Spec:** `docs/superpowers/specs/2026-12-17-easybiz-notifications-design.md` (Scheduling & digests). Builds on Slices 1–3,5 (merged): `notify()`, `Delivery`, `Preference`, `effective_channels`, `process_due_deliveries`, kinds registry.

**Deferred:** the cadence selector in the Account→Notifications UI (folds into Slice 3b, which also adds template/channel-config admin UIs). This slice makes cadence settable via the preferences API and fully functional end-to-end.

## Global Constraints

- Backend tests on **real PostgreSQL**; email via `locmem`. House style: `queries.py`/`commands.py`; `StrEnum`; terse docstrings; **minimal inline comments**; imports at top.
- In-app is never digested (it's synchronous and per-item). Digesting is per `(user, kind, channel, window)`.
- No new secrets/auth surface → no dedicated security review (whole-branch review at the end).

## Review Focus

- **Window grouping correctness:** two digestable notifications of the same kind to the same user in the same window → exactly one combined message (not two, not zero); different windows/kinds/channels/users don't merge (Task 3).
- **Immediate unaffected:** a kind that isn't digestable, or a user on `immediate` cadence, still sends one message per notification right away (Task 2/3) — existing Slice-2 behavior unchanged.
- **Group send failure:** a failed digest send retries/goes-dead as a group without sending a partial, and doesn't mark any row sent (Task 3).
- **Cadence resolution & isolation:** per-kind cadence beats user-default beats `immediate`; the preferences API reads/writes only the caller's cadence (Task 1/4).

---

## Task 1: Cadence + `digest_key` schema + resolution

**Files:** `enums.py`, `models.py` (+migration), `kinds.py`, `queries.py`; Test `tests/test_digest_prefs.py`

**Interfaces — Produces:**
- `DigestCadence(StrEnum)` = `IMMEDIATE="immediate"`, `HOURLY="hourly"`, `DAILY="daily"` + `.choices()`.
- `Preference` gains `cadence = CharField(default="immediate")`.
- `Delivery` gains `digest_key = CharField(max_length=200, null=True, blank=True)` with an index on `(digest_key,)`.
- `kinds.py`: set `core.role_changed` `digestable=True`.
- `queries.effective_cadence(user_id, kind_key) -> str`: `{kind: cadence}` from the user's `Preference` rows → per-kind ?? `"*"` ?? `"immediate"`.

- [ ] Step 1: Failing test — default cadence is `immediate`; a `"*"` cadence pref applies to a kind with no override; a per-kind cadence beats the `"*"` default.
- [ ] Step 2: Run → FAIL. `uv run pytest tests/test_digest_prefs.py -v`
- [ ] Step 3: Add enum, model fields (+`makemigrations notifications`), `core.role_changed` digestable, `effective_cadence`.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat: digest cadence + digest_key schema + resolution`.

## Task 2: `notify()` stamps digest deliveries

**Files:** `service.py`; Test extend `tests/test_notify_deliveries.py`

**Interfaces:**
- Consumes: Task 1 `effective_cadence`, `DigestCadence`, kind `digestable`.
- Produces: in `notify()`, per recipient + async channel: if `spec.digestable` and `effective_cadence(user, kind) != "immediate"`, compute the window (`_digest_window(cadence, now)` → `(window_key, window_close)`), set `digest_key = f"{user_id}:{kind}:{channel}:{window_key}"`, `status=PENDING`, `next_attempt_at=window_close`, `scheduled_for=window_close`; otherwise an immediate delivery as today (`digest_key=None`). `_digest_window("hourly", now)` floors to the hour (close = +1h); `"daily"` floors to the day (close = +1d).

- [ ] Step 1: Failing test — a user on `hourly` cadence for a digestable kind with email enabled: two `notify(...)` calls → two `Delivery` rows sharing the same `digest_key`, both `scheduled_for` in the future (this window's close), none due now; a user on `immediate` → an immediate email delivery (`digest_key` null, due now).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `_digest_window` + the stamping branch.
- [ ] Step 4: Run → PASS (existing `test_notify_deliveries` green).
- [ ] Step 5: Commit `feat: notify() stamps digestable deliveries with a window key`.

## Task 3: Worker coalesces due digest groups

**Files:** `service.py` (`process_due_deliveries`); Test `tests/test_digest_worker.py`

**Interfaces:**
- Produces: after the existing per-item loop (which now processes only `digest_key IS NULL` deliveries), `process_due_deliveries` handles digest groups: for each distinct `digest_key` among `pending` deliveries with `scheduled_for <= now`, in one `transaction.atomic()` lock the group (`select_for_update(skip_locked)`), render **one** combined message (subject e.g. `"{n} new notifications"`; body = the group's payload bodies joined), resolve the channel, `deliver(target=<group target>, subject, body, data={})` once; on `ok` mark **all** rows `sent`; on failure bump `attempts`/backoff (or `dead` past the cap) on all rows in the group — never a partial send.

- [ ] Step 1: Failing tests (`locmem`, email enabled, `hourly`): enqueue two digestable deliveries sharing a `digest_key` with `scheduled_for` in the past → `process_due_deliveries()` → exactly **one** email in `mail.outbox` whose body references both, and both rows `sent`; a group whose channel send fails → both rows `pending` with `attempts=1`, outbox empty; a not-yet-due digest group (`scheduled_for` future) → untouched; an immediate (`digest_key` null) delivery still sends individually.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement the grouping/coalescing pass (keep the per-item pass for `digest_key IS NULL`).
- [ ] Step 4: Run → PASS (existing `test_run_notifications` green).
- [ ] Step 5: Commit `feat: worker coalesces digest groups into one message`.

## Task 4: Cadence in the preferences API

**Files:** `schemas.py`, `commands.py`, `queries.py`, `api.py`; Test extend `tests/test_notif_preferences_api.py`

**Interfaces:**
- Produces: `PreferenceItem` gains `cadence: str = "immediate"`. `commands.set_user_preferences(user_id, rows)` accepts `(kind, channels, cadence)` and stores cadence. `queries.get_user_preference_rows(user_id) -> list[{kind, channels, cadence}]` for the API. `GET /preferences` returns items with `cadence`; `PUT /preferences` accepts + persists it. `KindOut` (from `/kinds`) gains `digestable: bool` so a UI can show the cadence control only where it applies. (`effective_channels` unchanged; it still reads channels.)

- [ ] Step 1: Failing tests — PUT prefs with `{kind, channels, cadence:"daily"}` then GET → round-trips cadence; a second user's prefs unaffected (isolation); `GET /kinds` marks `core.role_changed` `digestable: true`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement (schema field, command signature, query, API shaping). Keep the Slice-3 `_prefs_out` helper's callers working.
- [ ] Step 4: Run → PASS (existing `test_notif_preferences*` green; update the Slice-3 prefs tests/call sites for the new tuple/field as needed).
- [ ] Step 5: Commit `feat: cadence in the preferences API + digestable in kinds catalog`.

---

## Self-review

- **Spec coverage (digests):** cadence pref ✓ (T1/T4), window stamping ✓ (T2), worker coalescing ✓ (T3), in-app per-item preserved (async-only digest) ✓, API carries cadence ✓ (T4). Deferred: UI cadence selector (3b).
- **Type consistency:** `effective_cadence` (T1) → `notify()` (T2); `digest_key`/`scheduled_for` written in T2, read/grouped in T3; `set_user_preferences` tuple shape (T4) matches its Slice-3 callers (update them); `PreferenceItem.cadence` ↔ model `cadence`.
- **Review Focus → tests:** grouping correctness + no-merge-across-boundaries (T3), immediate unaffected (T2/T3), group-failure no-partial (T3), cadence resolution + isolation (T1/T4). Pinned.
- **Migration note:** `set_user_preferences` signature changes from `(kind, channels)` to `(kind, channels, cadence)` — Slice-3 callers/tests must be updated in Task 4 (caught here so it isn't a surprise).
