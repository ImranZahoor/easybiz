# Reference labels — EntryOut user/project as Ref{id,label} — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Replace the raw-UUID foreign keys in the timesheets API (`EntryOut.user_id`/`project_id`) with embedded `Ref{id,label}` objects resolved server-side (no N+1), then render the labels in the frontend tables — establishing the convention for every parent-child table.

**Architecture:** Paired BE→FE. Backend adds a shared `Ref` schema + a per-model `display_label` + a `ref()` helper for in-schema FKs and a batch user-label helper for the cross-schema user reference; `EntryOut` gains `user`/`project` Refs (additive — keep `user_id`/`project_id` one release). No N+1: `select_related('project')` for the FK, one `User.objects.filter(id__in=…)` batch for users. Then the frontend regenerates the client and renders `entry.user.label`/`entry.project.label`, sorts/filters those columns by label, and reads `entry.user.id` where ids were compared.

**Tech Stack:** Django 6.1 + django-ninja + django-tenants (User is a SHARED/public app; Entry is tenant-schema, so `Entry.user_id` is a plain UUIDField with NO FK — cross-schema); PostgreSQL; pytest on real Postgres. Frontend: orval + React + DataGrid.

**Spec:** `docs/superpowers/specs/2026-12-01-easybiz-reference-labels-design.md`.

## Global Constraints
- **Additive first:** keep `EntryOut.user_id`/`project_id` alongside the new `user`/`project` Refs for this release so nothing breaks; a later cleanup drops the raw ids once no client reads them.
- **No N+1:** `Entry.project` is a real FK → `select_related('project')`. `Entry.user_id` is a cross-schema soft ref (users is SHARED) → batch: collect distinct user_ids, one `User.objects.filter(id__in=…).values('id','name','email')`, build an id→label map. A review-queue of N entries must stay O(1) queries, proven with `assertNumQueries`/`django_assert_num_queries`.
- Label formats: **user** = `name or email`; **project** = `f"{code} — {name}"`.
- Backend tests on real Postgres (no SQLite/mocks). House style: no module docstrings, terse docstrings, imports at top.
- Gate: backend `uv run pytest` green; frontend `bun run --filter '*' typecheck`/`test`/`build`. No co-author/emoji lines. The timesheets API shape changes → security-review not required (no authz change) but regenerate the orval snapshot.

## Review Focus
- **N+1 on the entry list** — a list of entries spanning multiple users + projects resolves labels in a bounded number of queries (not per-row) → Task 2 `assertNumQueries` test.
- **User without a name** — `display_label` falls back to email (name is `blank=True`) → Task 1 test.
- **Missing/deleted user or project** — an entry whose `user_id` has no matching User (edge: user removed) → the Ref label degrades gracefully (e.g. the id or "Unknown"), not a crash → Task 2 test.
- **own-entry gate still works** — the frontend's self-approval check moves from `user_id` to `user.id`, same result → Task 4 test.
- **FK column sort/filter by label** — the Review-queue/My-time Employee + Project columns sort and filter by the human label, not the UUID → Task 4 test.

---

## PART A — Backend (PR 1, branch `ref-labels-backend`)

### Task 1: `Ref` schema + label helpers

**Files:**
- Modify: `easybiz/core/api/types.py` — add `class Ref(Schema): id: str; label: str`.
- Modify: `easybiz/core/users/models.py` — add `User.display_label` property (`self.name or self.email`).
- Modify: `easybiz/modules/timesheets/models.py` — add `Project.display_label` property (`f"{self.code} — {self.name}"`).
- Create: `easybiz/core/api/refs.py` — `ref(obj) -> Ref` (= `Ref(id=str(obj.pk), label=obj.display_label)`) for in-schema objects; `label_users(user_ids: Iterable) -> dict[str, str]` (one query, id→label map via `User.objects.filter(id__in=…)`, using `display_label`).
- Test: `tests/test_ref_labels.py`.

- [ ] **Step 1: Write failing tests** — `User(name='', email='a@x.com').display_label == 'a@x.com'`; `User(name='Bilal Ahmed', email=…).display_label == 'Bilal Ahmed'`; `Project(code='ACME-WEB', name='Acme website').display_label == 'ACME-WEB — Acme website'`; `ref(project)` → `Ref(id=str(project.id), label='ACME-WEB — Acme website')`; `label_users([u1.id, u2.id])` returns both labels in ≤1 query (`django_assert_num_queries(1)`), and an unknown id is simply absent from the map.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the schema, the two `display_label` properties, and `refs.py`.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add Ref schema + display_label + label helpers".

### Task 2: `EntryOut.user`/`project` Refs, no N+1

**Files:**
- Modify: `easybiz/modules/timesheets/types.py` — `EntryOut` gains `user: Ref` + `project: Ref` (keep `user_id`/`project_id` additively). Since users need a batch map, change how EntryOut is built for lists: add `EntryOut.of(entry, user_labels: dict[str,str])` (user label from the map; project via `ref(entry.project)`).
- Modify: `easybiz/modules/timesheets/queries.py` — `entries_for(...)`: `select_related('project')` on the queryset, collect the entries, batch `label_users(distinct user_ids)`, build each `EntryOut.of(entry, user_labels)`. Single-entry paths (submit/approve/reject returning one EntryOut) build a 1-key map.
- Modify: `easybiz/modules/timesheets/api.py`/`commands.py` as needed so every `EntryOut` is built with its user map.
- Test: `tests/test_ref_labels.py` (+ extend `tests/test_timesheets_and_events.py`).

**Interfaces:**
- Produces: `EntryOut.user: Ref`, `EntryOut.project: Ref` (+ legacy `user_id`/`project_id`). `EntryOut.of(entry, user_labels)`.

- [ ] **Step 1: Write failing tests** — a list of entries across 2 users + 2 projects: each `EntryOut.user.label`/`project.label` is correct; the whole list resolves in a BOUNDED query count (`django_assert_num_queries(≤3)`: entries + select_related project in 1, users batch in 1), NOT per-row; an entry whose `user_id` has no User → `user.label` degrades to the id (or "Unknown") not a crash; `user_id`/`project_id` still present (back-compat).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run → PASS** (+ the full timesheets suite stays green).
- [ ] **Step 5: Commit** "EntryOut: embed user/project Ref labels (batched, no N+1)".

### Task 3: Regenerate the OpenAPI snapshot + verify

- [ ] **Step 1:** `bun run --filter @easybiz/api-client refresh-schema` (re-exports `openapi.json` with the new EntryOut shape). Confirm `EntryOut` now has `user`/`project` objects.
- [ ] **Step 2:** `bun run --filter @easybiz/api-client generate` → regenerate `src/generated`. Typecheck the package.
- [ ] **Step 3: Commit** "Regenerate API client for EntryOut Ref labels" (openapi.json + generated).

> PART A ships as PR 1. PART B stacks on it.

---

## PART B — Frontend (PR 2, branch `ref-labels-frontend`, stacked on PR 1)

### Task 4: Render labels; sort/filter + own-entry by the Ref

**Files:**
- Modify: `apps/shell/src/routes/timesheets/ReviewQueue.tsx` — Employee column renders `entry.user.label` (not the mono `user_id`); Project column renders `entry.project.label`; their `sortValue`/`filterValue` use the labels; the own-entry gate (`canApprove`/`blockedReasonFor`) reads `entry.user.id` instead of `entry.user_id`.
- Modify: `apps/shell/src/routes/timesheets/entries.ts` — `canApprove` compares `entry.user.id === viewer.id`.
- Modify: `apps/shell/src/routes/timesheets/MyTime.tsx` — Project column renders `entry.project.label`; sort/filter by it.
- Modify: `EntryPanel.tsx` — show the project + employee labels (was the mono ids).
- Test: the above screens' tests + `entries.test.ts`.

- [ ] **Step 1: Update tests** — Review queue shows "Bilal Ahmed" / "ACME-WEB — Acme website" (labels), not UUIDs; sorting the Employee column orders by name; filtering Project by text matches the label; the own-entry row ("Your own entry", no Approve) still detected via `user.id`; My time + EntryPanel show labels. Update the mocked `EntryOut` fixtures to the new `{user:{id,label}, project:{id,label}}` shape.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the label rendering + `user.id` comparison + label-based sort/filter.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Show user/project labels in timesheet tables (Ref)".

---

## Notes for the executor
- `Entry.user_id` is a cross-schema soft reference (User is a SHARED/public app) — there is NO FK; do NOT try `select_related('user')`, it will error. Batch via `label_users`.
- `Entry.project` IS a real FK — `select_related('project')` is correct.
- Keep the raw `user_id`/`project_id` fields this release (additive); a follow-up drops them once nothing reads them.
- This establishes the `Ref` convention; later slices apply `ref()`/`label_*` to the audit log (actor/target), users (roles), platform audit (operator/tenant), etc. — no new design decision, just reuse.
