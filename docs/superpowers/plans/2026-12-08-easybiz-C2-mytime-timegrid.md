# C2 — My time TimeGrid Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the My time table + Log-time dialog with the designed **weekly TimeGrid** — rows = projects, columns = Mon–Sun + Total, cells are inline-editable hour inputs that save drafts as you type, with per-cell status styling, week navigation, "Add project row", "Submit N drafts", and a rejected-entry banner.

**Architecture:** Two paired PRs. **BE PR** adds the entry mutations the grid needs: a date-range filter on the entries read, `PATCH /entries/{id}` (edit the caller's own draft/rejected entry) and `DELETE /entries/{id}` (delete the caller's own draft — how a cell is cleared). **FE PR** rebuilds `MyTime` as a project×day grid (a new route-level `MyTimeGrid`), inline-editing hours through create/patch/delete, plus a cell **SidePanel** for the note + details (per the house rule: edit = SidePanel), week nav, add-row, and bulk submit (looping the existing submit).

**Tech Stack:** Backend — Django 6.1 + django-tenants + django-ninja + Postgres (tests on real Postgres). Frontend — Bun + Vite + React 18 + TS strict + TanStack Query + orval + `@easybiz/ui`; Vitest/RTL.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (Phase C · C2) + `frontend/design-notes/tenant-admin-and-account.md` → "My time — a weekly TimeGrid".

## Global Constraints

- House style: no module docstrings; terse one-line docstrings; minimal comments; imports at top.
- Backend tests on **real PostgreSQL**. Frontend gate: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`, all green. Regenerate the api-client after the BE PR merges before/within the FE PR.
- `gh auth switch --user ImranZahoor` before PR create. NO co-author/attribution/emoji lines. Branch off `main`; commit/push only when the controller says so.
- The new mutations are **ownership- and status-guarded** (only the caller's OWN entries; only draft/rejected editable; only draft deletable) → **security-review the BE PR before opening it**.
- Forms/edit = right **SidePanel**, not a dialog (the per-cell note/detail editor).

## Review Focus

- **PATCH/DELETE on another user's entry** → 404 (not 403, to avoid leaking existence), never mutates. (T2/T3 tests.)
- **PATCH a submitted/approved entry, or DELETE a non-draft entry** → rejected (409/400), state unchanged — you can't rewrite history by editing a reviewed cell. (T2/T3 tests.)
- **hours out of range** (`<= 0` or `> 24`) on PATCH → rejected with a field error (the model's CheckConstraint must not 500). Clearing a cell routes to DELETE, never a `0`-hours PATCH. (T2/T4 tests.)
- **A (project, day) cell that already has multiple entries** (the model permits it) → the grid shows the **summed** hours **read-only** with a hint to open the cell panel; it never silently edits one of several. (T4 tests.)
- **Week boundary / empty week** → the grid renders Mon–Sun of the shown week with empty editable cells; prev/next week navigation refetches the right range; "today's" week is the default. (T1/T4 tests.)

---

## File Structure

**Backend:**
- Modify `easybiz/modules/timesheets/api.py` — add `from`/`to` to `list_entries`; add `PATCH /entries/{id}`, `DELETE /entries/{id}`.
- Modify `easybiz/modules/timesheets/commands.py` — `update_entry`, `delete_entry` command functions (+ their param dataclasses) with the own + status guards.
- Modify `easybiz/modules/timesheets/queries.py` — date-range in `entries_for`/`entries_queryset`.
- Modify `easybiz/modules/timesheets/types.py` — `EntryUpdateIn { hours, note? }`.
- Tests: the timesheets entries test module.

**Frontend:**
- Create `apps/shell/src/routes/timesheets/MyTimeGrid.tsx` — the project×day grid.
- Create `apps/shell/src/routes/timesheets/timeGridModel.ts` — pure helpers (week model, group entries by project+day → cells, cell state).
- Modify `apps/shell/src/routes/timesheets/MyTime.tsx` — compose the week header + grid (replaces the DataGrid + `LogEntryDialog`).
- Create `apps/shell/src/routes/timesheets/CellPanel.tsx` — the SidePanel to edit a cell's hours + note + submit (reuses patterns from the existing `EntryPanel` where sensible).
- Modify `apps/shell/src/routes/timesheets/entries.ts` — hooks for the week read (with range), update, delete.
- Remove/retire `LogEntryDialog.tsx` once the grid covers creation (grep first).
- Tests: `MyTimeGrid.test.tsx`, `timeGridModel.test.ts`, `MyTime.test.tsx` (rewrite).

---

## Task 1: Date-range filter on the entries read

**Files:** `modules/timesheets/api.py`, `modules/timesheets/queries.py`; test in the entries test module.

**Interfaces:** `GET /api/timesheets/entries?from=<date>&to=<date>` (optional) — restricts the result to `work_date` in `[from, to]`. Composes with the existing own/all + `status`/`user_id` behavior. `entries_queryset`/`entries_for` gain `start: date | None, end: date | None`.

- [ ] **Step 1: Write failing tests** — a user with entries across three weeks, `GET /entries?from=&to=` returns only the in-range ones; no range → unchanged (all own). 
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** the optional range params + queryset filter.
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`feat: date-range filter on GET /timesheets/entries`).

## Task 2: PATCH /entries/{id} — edit own draft/rejected

**Files:** `modules/timesheets/api.py`, `modules/timesheets/commands.py`, `modules/timesheets/types.py`; tests.

**Interfaces:** `PATCH /api/timesheets/entries/{id}` (auth `timesheets.entry.create`), body `EntryUpdateIn { hours: Decimal, note: str = "" }` → `EntryOut`. `commands.update_entry(UpdateEntryParams{user_id, entry_id, hours, note})`: the entry must be the caller's own AND status in {draft, rejected}; updates hours (model enforces 0 < hours <= 24 → surface a 422 field error, not a 500) + note; **status unchanged** (editing a rejected entry leaves it rejected; the user resubmits explicitly). Not-own or missing → 404; wrong status → 409.

- [ ] **Step 1: Write failing tests** — own draft edit → new hours/note; own rejected edit → updated, still `rejected`; another user's entry → 404 (no change); a submitted/approved entry → 409; `hours=0`/`hours=25` → 422, unchanged.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** the command (own + status guard) + route + DTO.
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`feat: PATCH /timesheets/entries/{id} (edit own draft/rejected)`).

## Task 3: DELETE /entries/{id} — delete own draft

**Files:** `modules/timesheets/api.py`, `modules/timesheets/commands.py`; tests.

**Interfaces:** `DELETE /api/timesheets/entries/{id}` (auth `timesheets.entry.create`) → `204`. `commands.delete_entry(DeleteEntryParams{user_id, entry_id})`: only the caller's OWN **draft** entry is deletable (clearing a grid cell). Not-own or missing → 404; non-draft (submitted/approved/rejected) → 409.

- [ ] **Step 1: Write failing tests** — own draft → 204, gone; another user's draft → 404, still there; own submitted/approved/rejected → 409, unchanged.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`feat: DELETE /timesheets/entries/{id} (own draft)`).

> After Task 3: **security-review** the three mutations (ownership + status guards, no cross-user edit, no history rewrite, hours-range 422 not 500), then open the BE PR, merge, and **regenerate the api-client** so the FE sees the range params + PATCH/DELETE hooks + `EntryUpdateIn`.

## Task 4: The weekly TimeGrid (frontend)

**Files:** create `MyTimeGrid.tsx`, `timeGridModel.ts`; modify `MyTime.tsx`, `entries.ts`; tests `MyTimeGrid.test.tsx`, `timeGridModel.test.ts`, rewrite `MyTime.test.tsx`.

**Interfaces:**
- `entries.ts` hooks: `useWeekEntries(fromISO, toISO)` (the range read), `useCreateEntry` (existing), `useUpdateEntry` (PATCH), `useDeleteEntry` (DELETE), `useSubmitEntry` (existing). `useProjects` (existing).
- `timeGridModel.ts` (pure, unit-tested): given the week's entries + the visible projects, produce rows `{ project, cells: Record<dayISO, Cell> }` where a `Cell` is `{ entryId?, hours, status?, state, editable, multiple }` — `multiple:true` + summed hours + `editable:false` when a (project,day) has >1 entry; `state` ∈ draft|submitted|approved|rejected|empty; day totals + week total.

**Behavior (per design):**
- Week header: `‹ {start}–{end} ›` prev/next (default = current week, Mon–Sun), a "Submit N drafts" button (N = draft cells this week), and "Add project row".
- Grid: rows = projects that have entries this week ∪ rows the user added via "Add project row" (a `Select` of projects not already shown). Columns = Mon…Sun + TOTAL; a Day-total footer row.
- Each cell: an editable hours input when the cell is empty, draft, or rejected; read-only (locked) when submitted/approved or `multiple`. State styling: draft = dashed, submitted = accent-wash, approved = ink, rejected = warn, empty = muted.
- **Inline save** (on blur / debounced, not per keystroke): empty→value = create draft; draft/rejected→new value = PATCH; value→cleared = DELETE the draft. Reuse a per-cell text buffer like the existing `TimeGrid` `HoursCell` so typing isn't clobbered by refetch. Surface a 422 (bad hours) as a cell error + toast; refetch/invalidate the week on success.
- "Submit N drafts" → submit every draft entry in the week via the existing submit hook (`Promise.allSettled`), then a toast summarizing successes/failures; invalidate the week.
- Rejected cells: a warn banner above the grid with the review note ("… was rejected — {review_note}"), and the cell styled warn.

- [ ] **Step 1: Write failing tests** — `timeGridModel`: groups entries into project rows × day cells; a day with two entries for one project → `multiple`, summed, not editable; day/week totals correct; empty week → all-empty rows. `MyTimeGrid` (mock the hooks): renders a row per project + 7 day columns + totals; typing into an empty cell calls create with `{project_id, work_date, hours}`; editing a draft calls update; clearing calls delete; a submitted cell is read-only; "Submit N drafts" submits each draft; prev/next week refetches with the new range; the rejected banner shows the review note.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** `timeGridModel.ts`, `MyTimeGrid.tsx`, the hooks, and rewrite `MyTime.tsx` to the week header + grid.
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`feat: My time weekly TimeGrid (inline draft editing, week nav, submit)`).

## Task 5: Cell detail SidePanel (note + hours + submit)

**Files:** create `CellPanel.tsx`; modify `MyTimeGrid.tsx` (open on a cell's detail affordance), `MyTime.test.tsx`/new test.

**Interfaces:** clicking a cell's detail affordance opens a right `SidePanel` showing that (project, day) entry: hours + **note** (textarea) + status, with Save (PATCH) and, for a draft/rejected entry, **Submit**; for a `multiple` cell, it lists the entries read-only. This is where notes are edited (the inline cell only does hours), honoring the house rule that edit = SidePanel.

- [ ] **Step 1: Write failing tests** — opening a draft cell's panel shows its hours+note; editing the note + Save calls update with the note; Submit calls submit; a submitted cell's panel is read-only (no Save/Submit).
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** `CellPanel` + wire the open affordance; retire `LogEntryDialog` (grep for other importers first).
- [ ] **Step 4: Run, confirm pass + full gate.**
- [ ] **Step 5: Commit** (`feat: My time cell SidePanel (note + submit)`).

> After Task 5: open the FE PR; controller runs a whole-branch review before handoff.

---

## Notes / calls
- **One editable entry per cell.** The grid edits/creates a single draft per (project, day); a pre-existing multi-entry cell is shown summed + read-only (open the panel to see them). No unique DB constraint is added (would need a data migration); the grid just doesn't create a second entry where one editable draft already exists.
- **Clearing a cell = DELETE the draft** (the model forbids `0` hours), only for drafts; submitted/approved/rejected cells are locked against inline clearing.
- **Editing a rejected entry keeps it rejected** until the user explicitly submits (via the cell panel or "Submit N drafts" — submit already accepts draft **or** rejected).
- **Notes live in the SidePanel**, not the inline cell (the cell is the fast hours path); this also replaces `LogEntryDialog`.
- **Bulk submit loops the existing per-entry submit** (no new endpoint) with a partial-result toast.
- Not building: the `G`-key single-key grid shortcuts and "Enter adds a note" keystroke (deferred — Tab between inputs works natively); the notifications bell.
