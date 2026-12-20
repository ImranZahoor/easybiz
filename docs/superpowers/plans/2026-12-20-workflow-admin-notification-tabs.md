# Workflow Admin screen + Notification settings tabs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give tenant admins a UI to view/configure workflow definitions (currently API-only), and regroup the long Notifications admin page into tabs.

**Architecture:** Backend adds a `GET /definitions/{id}` endpoint, a `CORE_MENU` item, and an hr data migration granting `core.workflow.manage` to `hr_admin`. Frontend adds a `/workflows` list + a full-page `/workflows/:id` editor (reusing a parameterized Policies `ConditionBuilder`), and wraps the Notifications cards in `@easybiz/ui` Tabs.

**Tech Stack:** Django-ninja + django-tenants (real PostgreSQL); React 18 + TS + TanStack Query (orval-generated client) + `@easybiz/ui`; vitest + RTL.

**Spec:** `docs/superpowers/specs/2026-12-20-workflow-admin-notification-tabs-design.md`

## Global Constraints
- House style: no module docstrings; terse one-line docstrings; minimal inline comments; **all imports at module top, including inside migration RunPython functions**; **no underscore prefix on new helper functions**; use enums not string literals; reads live in `queries.py` (CQRS).
- Backend tests run on real PostgreSQL (no sqlite/mocks). Frontend tests use vitest + RTL with mocked data hooks (the established pattern).
- UI: a list screen's primary action goes in the `DataGrid` `actions` slot; `Delete` = destroy (confirm). Complex multi-step editor is a full page, not a SidePanel.
- `core.workflow.manage` is already registered in `core_permissions.py` + seeded — do NOT re-register it; grant it only via the hr migration.
- Security-review the `core.workflow.manage` grant + endpoint authz before the PR.
- Do not break the Policies screen: `ConditionBuilder` must keep its current subject/resource/context default when no new prop is passed.

## Review Focus
- A workflow step condition referencing `subject.*`/`resource.*` silently never matches (only `context` is in the engine's eval env) — the editor must only offer `context` (Task 2/4).
- The hr grant migration must be idempotent and apply to already-provisioned tenants, not only fresh enables (Task 1).
- `GET /definitions/{id}` on a missing/non-UUID id must 404, not 500 or a null body (Task 1).
- `approver_ref` sent as the wrong kind (role name vs user UUID) routes to nobody — pin it per approver type (Task 4).
- A step with no routing condition must serialize `condition: {}` (engine treats falsy as always-applies), not a half-built leaf (Task 4).
- The Workflows menu item must be hidden from users without `core.workflow.manage` (Task 1).

---

## Task 1: Backend enablement — get-by-id, menu item, hr grant, client regen

**Files:**
- Modify: `easybiz/core/workflow/api.py` (add GET by id), `easybiz/core/iam/service.py` (CORE_MENU)
- Create: `easybiz/modules/hr/migrations/0025_hr_admin_workflow_manage.py`
- Test: `tests/test_workflow_definitions.py`, `tests/test_iam_menu.py` (or the existing menu test), a grant test in `tests/test_hr_*` or reuse `tests/test_workflow_definitions.py`
- Then: refresh + regenerate `@easybiz/api-client`

**Interfaces:**
- Produces: `GET /api/core/workflow/definitions/{definition_id}` → `DefinitionOut` (auth `perm("core.workflow.manage")`), 404 via `commands.WorkflowError("definition not found", 404)` when `queries.get_definition` returns None. After regen: `useEasybizCoreWorkflowApiGetDefinition(id)` hook.
- Produces: `CORE_MENU` entry `{"label": "Workflows", "route": "/workflows", "permission": "core.workflow.manage"}` after the Policies entry.
- Produces: `hr_admin` role holds `core.workflow.manage` on every tenant.

- [ ] Step 1: Failing test — add to `tests/test_workflow_definitions.py`: create a definition, `GET /api/core/workflow/definitions/{id}` returns 200 with its `request_type`; a random UUID returns 404. Add a `menu_for` test (unit, in a tests module that imports `easybiz.core.iam.service.menu_for`): a perm set containing `core.workflow.manage` yields an item with route `/workflows`; a set without it does not.
- [ ] Step 2: Run → FAIL (endpoint 404s as not-found route / menu item absent).
- [ ] Step 3: Implement the endpoint in `api.py` mirroring `get_request` (call `queries.get_definition(definition_id)`, raise `commands.WorkflowError(...,404)` on None else return it). Add the `CORE_MENU` dict after Policies.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Write `migrations/0025_hr_admin_workflow_manage.py` mirroring `0019_hr_role_reads.py`: `RunPython` that `get_or_create`s `RolePermission(role=hr_admin, permission="core.workflow.manage")` (get_or_create the `hr_admin` Role first). Deps: `("hr", "0024_backfill_leave_workflow")`, `("iam", "<latest>")`. Imports at top of the migration.
- [ ] Step 6: Test the grant — apply migrations in a provisioned tenant and assert `hr_admin` holds `core.workflow.manage`; assert idempotent (running `grant` twice adds no duplicate). Run → PASS.
- [ ] Step 7: Refresh schema + regen client: `bash frontend/packages/api-client/scripts/refresh-schema.sh` then `bun run --filter @easybiz/api-client generate`. Verify a `useEasybizCoreWorkflowApiGetDefinition` hook now exists.
- [ ] Step 8: Commit `feat: workflow get-by-id endpoint + Workflows menu item + hr_admin grant + client regen`

## Task 2: Parameterize ConditionBuilder for a restricted root set

**Files:**
- Modify: `frontend/apps/shell/src/routes/policies/ConditionBuilder.tsx`
- Test: `frontend/apps/shell/src/routes/policies/ConditionBuilder.test.tsx`

**Interfaces:**
- Consumes: `ROOTS`, `emptyLeaf`, `LeafNode`, `Root` from `./condition`.
- Produces: `ConditionBuilderProps` gains optional `allowedRoots?: readonly string[]` (default `ROOTS`) and `defaultLeaf?: () => LeafNode` (default `emptyLeaf`). Internally, root option list, new-leaf var prefix (`${allowedRoots[0]}.`), and new-leaf creation use these instead of the module constants; props thread through the recursive render.

- [ ] Step 1: Failing test — render `ConditionBuilder` with `allowedRoots={['context']}` and assert the root selector offers only `context` (no `subject`/`resource` option), and a newly added leaf's var starts with `context.`. Add a second test asserting the default (no prop) still offers all three roots (Policies unchanged).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Add the two optional props; replace internal `ROOTS`/`emptyLeaf()` uses with `allowedRoots`/`defaultLeaf()`, threading them through the recursive `ConditionBuilder` calls. Keep defaults equal to current behavior.
- [ ] Step 4: Run → PASS + `bun run --filter @easybiz/shell typecheck`.
- [ ] Step 5: Commit `feat: ConditionBuilder accepts a restricted root set`

## Task 3: Workflow list screen + data module + routes + menu wiring

**Files:**
- Create: `frontend/apps/shell/src/routes/workflows/workflowAdmin.ts`, `frontend/apps/shell/src/routes/workflows/Workflows.tsx`
- Modify: `frontend/apps/shell/src/app/routes.tsx` (static imports + 3 child routes)
- Test: `frontend/apps/shell/src/routes/workflows/Workflows.test.tsx`

**Interfaces:**
- Consumes: generated hooks `useEasybizCoreWorkflowApiListDefinitions`, `...UpdateDefinition`, `...DeleteDefinition`, type `DefinitionOut`.
- Produces: `workflowAdmin.ts` exporting `useWorkflowDefinitions()`, `useUpdateDefinition()`, `useDeleteDefinition()`. `Workflows` component. Routes `/workflows`, `/workflows/new`, `/workflows/:id` (the latter two point at `WorkflowEditor` from Task 4 — add the routes now, import the editor once it exists).

- [ ] Step 1: Failing test — `Workflows.test.tsx` mocks `./workflowAdmin`: renders a row per definition (request_type, name, step count, active StatusChip); "New workflow" button navigates to `/workflows/new`; row click navigates to `/workflows/:id`; clicking deactivate calls `updateDefinition` with `is_active:false`; Delete calls `deleteDefinition`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `workflowAdmin.ts` (thin hook wrappers) and `Workflows.tsx` (`DataGrid` with the columns; "New workflow" in `actions` slot; row `onRowClick` navigate; a Decision/Status cell with activate-toggle + Delete-with-confirm). Register the 3 routes in `routes.tsx` with static imports matching peers. (The `/workflows/new` + `/workflows/:id` elements reference `WorkflowEditor`, delivered in Task 4 — import a minimal placeholder now or land Task 4's file first; executor's call.)
- [ ] Step 4: Run → PASS + typecheck.
- [ ] Step 5: Commit `feat: workflows list screen + routes + menu`

## Task 4: Workflow editor (full page)

**Files:**
- Create: `frontend/apps/shell/src/routes/workflows/WorkflowEditor.tsx` (may extract a `StepFields` subcomponent in the same file)
- Modify: `frontend/apps/shell/src/routes/workflows/workflowAdmin.ts` (add get + create hooks)
- Test: `frontend/apps/shell/src/routes/workflows/WorkflowEditor.test.tsx`

**Interfaces:**
- Consumes: `useEasybizCoreWorkflowApiGetDefinition` (Task 1 regen), `...CreateDefinition`, `...UpdateDefinition`; `ConditionBuilder` with `allowedRoots={['context']}` (Task 2); `useRoles()` (`roleAdmin.ts`), `useUsers()` (`userAdmin.ts`); types `DefinitionIn`/`StepIn`; `validateCondition` from `policies/condition`.
- Produces: the editor route component. Save payload is `DefinitionIn` with `steps: StepIn[]`, each `{order, name, condition, approver_type, approver_ref, fallback_role, rule, min_approvals, on_empty, require_context}`.

- [ ] Step 1: Failing test — `WorkflowEditor.test.tsx` (mocking the data hooks + `useRoles`/`useUsers`): filling the form and adding one step with approver_type `role` + a selected role sends `approver_ref` = the role **name**; switching approver_type to `user` + selecting a user sends `approver_ref` = the user **UUID**; a step with the condition toggle OFF sends `condition: {}`; with it ON sends the built `context.*` tree; Save calls create (new) or update (existing id). Add a test that an invalid condition blocks Save (via `validateCondition`).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement the full-page editor: definition fields; ordered steps (add/remove, explicit order); per-step approver_type Select driving the approver_ref picker (role Select → name; user Select → UUID); fallback_role role Select; rule/on-empty Selects (from the workflow enum string values); min_approvals number; require_context comma input; "Add routing condition" toggle gating `ConditionBuilder` (allowedRoots `['context']`), serializing `{}` when off. Guard Save with `validateCondition`. On success navigate back to `/workflows`.
- [ ] Step 4: Run → PASS + typecheck.
- [ ] Step 5: Commit `feat: workflow definition editor`

## Task 5: Notification settings tabs

**Files:**
- Modify: `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.tsx`
- Test: `frontend/apps/shell/src/routes/notifications/NotificationsAdmin.test.tsx` (create if absent)

**Interfaces:**
- Consumes: `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` from `@easybiz/ui`.

- [ ] Step 1: Failing test — render `NotificationsAdmin` (mocking its data hooks) and assert four tabs (Channels, Templates, Webhooks, Schedules); the Email-channel card is under Channels; switching to Webhooks shows the Webhooks card and hides the Email card; Schedules tab shows both the Timezone and Schedules cards.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Wrap the five existing `<Card>`s in `Tabs`/`TabsList`/`TabsContent` — Channels (Email), Templates, Webhooks, Schedules (Timezone + Schedules). No hook/state changes; default to Channels.
- [ ] Step 4: Run → PASS + typecheck.
- [ ] Step 5: Commit `feat: tab the notification settings screen`

---

## Self-review
- **Spec coverage:** menu + endpoint + grant (T1); condition-namespace fix (T2); list + routes (T3); editor (T4); notification tabs (T5). All spec sections covered.
- **Type consistency:** `DefinitionIn`/`StepIn` fields in T4 match `schemas.py`; `GetDefinition` hook consumed in T4 is produced by T1's endpoint + regen; `ConditionBuilder` props added in T2 consumed in T4; `workflowAdmin.ts` hooks defined T3, extended T4.
- **Review Focus → tests:** condition namespace (T2 + T4), grant idempotency/existing-tenants (T1 step 6), get 404 (T1 step 1), approver_ref kind (T4 step 1), empty-condition `{}` (T4 step 1), menu gating (T1 step 1). All pinned.
- **Proportion:** plan is signatures + test intents, not transcribed bodies. OK.
