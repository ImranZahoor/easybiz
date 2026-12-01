# Reference labels — showing names, not UUIDs, for foreign keys

**Status:** design (recorded for later build). Date: 2026-12-01.

## The problem
Tables render foreign keys as raw UUIDs. The Review queue shows the employee as
`03e54238-c78a-…` (the entry's `user_id`) and the project as `904c574e-…` (`project_id`) instead of
"Bilal Ahmed" and "ACME-WEB". The backend `EntryOut` (`easybiz/modules/timesheets/types.py:85`)
serializes `user_id`/`project_id` as bare strings; the frontend has nothing better to show.

This is **not a one-screen bug** — it's structural. Every parent→child table that references another
entity hits it: timesheet entries → user + project; the audit log → actor + target; users → roles;
tenant/platform audit → operator + tenant; future modules (expenses → category/employee, etc.). We need
**one convention**, applied the same way everywhere, not per-screen id-to-name hacks.

## Goal / Non-goals
**Goal:** every foreign key the UI shows carries a human-readable **label** resolved server-side, via a
single backend serialization convention + a single frontend rendering convention, with no N+1 queries.
**Non-goals:** a generic GraphQL-style `?expand=` graph (overkill now); client-side id→name lookup
tables (don't scale, go stale, duplicate the join the DB already does); changing how authorization or
the raw ids work (ids stay available for navigation/actions).

## Decision: embedded `Ref{ id, label }` on the DTOs (backend-resolved)

Each foreign key is serialized as a small **reference object** carrying both the id (for actions/links)
and a display label (for rendering):

```jsonc
// EntryOut, after
{
  "id": "…",
  "user":    { "id": "03e54238-…", "label": "Bilal Ahmed" },
  "project": { "id": "904c574e-…", "label": "ACME-WEB — Acme website" },
  "work_date": "2026-11-30", "hours": "7.0", "note": "…", "status": "submitted"
}
```

The client renders `row.user.label` / `row.project.label` and keeps `.id` for row-click navigation
(e.g. to `/users/<id>`), bulk actions, and the existing policy checks (own-entry = `entry.user.id === me.id`).

### Why this over the alternatives
- **vs frontend id→name lookup** (fetch all users + projects, map client-side): N+1 or needs the full
  lists loaded, goes stale, and re-implements the join in every screen. The DB already has the relation.
- **vs a generic `POST /labels {type, ids[]}` resolver endpoint**: centralized but adds a round-trip per
  table render and a type registry. Keep it in reserve as a *fallback* for ad-hoc cases (a label for an id
  the current payload didn't embed), not the primary path.
- **vs a generic `?expand=user,project` include mechanism**: more flexible, more machinery; the 95% case
  is "show the label", which `Ref` covers with zero query params. `expand` can layer on later if a screen
  needs the whole related object.

## The convention (what "centralized" means concretely)

### Backend
1. **One `Ref` schema** (shared, e.g. `easybiz/core/api/types.py`):
   ```python
   class Ref(Schema):
       id: str
       label: str
   ```
2. **A canonical label per model** — a `display_label` property (or a tiny registry mapping model →
   label-callable) so "how you name a User/Project/Role" lives in ONE place:
   - `User.display_label` → `self.name or self.email`
   - `Project.display_label` → `f"{self.code} — {self.name}"` (or just `code`; pick per design)
   Then a helper `ref(obj) -> Ref` = `Ref(id=str(obj.pk), label=obj.display_label)` used by every DTO.
3. **DTOs serialize FKs as `Ref`** via that helper: `EntryOut.user = ref(entry.user)`,
   `EntryOut.project = ref(entry.project)`. Apply the same in `AuditOut` (actor/target), `UserOut`
   (roles), platform `AuditOut` (operator/tenant), etc.
4. **No N+1** — the queries that feed these DTOs add `select_related('user', 'project')` /
   `prefetch_related` so labels come from the same round-trip. A review-queue of 500 entries stays 1-2
   queries, not 1000. (This is the one real cost to get right; it's a query annotation, not new infra.)
5. **Back-compat / rollout**: add the `Ref` fields **additively** (keep `user_id`/`project_id` for one
   release so nothing breaks), migrate the frontend to the labels, then drop the raw `*_id` fields in a
   follow-up once no client reads them. Regenerate the orval client each step.

### Frontend
- **A `Ref` type** (generated from the backend) + a tiny **`ReferenceCell`** convention: a DataGrid
  column for an FK renders `ref.label` (plain, or mono for codes), and — where useful — links to the
  entity by `ref.id`. One component/helper, reused by every table.
- `filterValue`/`sortValue` for an FK column use `ref.label` (so sorting/filtering a "Project" column
  works on the name, not the UUID — which also fixes the just-shipped sort/filter feature for these
  columns).
- Screens that compared ids (ReviewQueue's own-entry gate `entry.user_id === me.id`) switch to
  `entry.user.id === me.id` — same check, new field.

## Rollout (paired BE+FE, incremental)
Per the project's standing rule (backend gap → paired BE + FE PRs):
1. **BE**: `Ref` schema + `display_label` on `User`/`Project` + `ref()` helper + `EntryOut.user/project`
   (additive) + `select_related` in the entry queries + tests (labels present, no N+1 via
   `assertNumQueries`). 
2. **FE**: regenerate the client; render `user.label`/`project.label` in Review queue + My time +
   Projects; FK columns sort/filter by label; own-entry gate reads `user.id`. 
3. Extend the same convention to the **audit log** (actor/target), **users** (roles), and each new
   module's tables as they land — no new design decision needed, just apply `ref()`.
4. Drop the raw `*_id` fields once no client reads them.

## What's left to the builder
The `Ref` schema, the `display_label` convention + registry, the `ref()` helper, the `select_related`
annotations, and the additive DTO changes are all specified above; a plan will pin exact files/signatures
and the `assertNumQueries` tests. The label format for each entity (e.g. project = `code` vs `code — name`,
user = `name` vs `name <email>`) is the one open per-entity choice — default to the design's wording
(Review queue shows the employee's full name and the project code).
