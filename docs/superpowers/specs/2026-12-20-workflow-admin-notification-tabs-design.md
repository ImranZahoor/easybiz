# Workflow Admin screen + Notification settings tabs — design

## Intent & why
The workflow/approval engine (`easybiz.core.workflow`) now powers timesheet and leave approvals, but definitions can only be created/edited via the REST API — there is no UI. Tenant admins need to view and configure approval workflows (steps, approvers, routing conditions) without Swagger. Separately, the Notifications admin screen (`/notifications`) is one long scroll of five cards; grouping them into tabs cuts the scrolling.

## Part A — Workflow Admin screen

### Goals
- List all workflow definitions for the tenant; create, edit, activate/deactivate, delete.
- A full-page editor for a definition and its ordered steps, including each step's ABAC routing condition.
- Visible only to holders of `core.workflow.manage`, and make that permission grantable to non-owner roles.

### Non-goals (deferred)
- Drag-to-reorder steps (use explicit `order` numbers for now).
- A registry-driven dropdown of known `request_type`s (free text + suggestions for now).
- Definition versioning / change history.
- A generic unified "approvals" inbox (the per-module review screens already cover acting).

### Approaches considered
1. **Full-page editor at `/workflows/:id`** (CHOSEN) — a list route plus a dedicated editor route. The step list + per-step `ConditionBuilder` need vertical room; a full page reads best and matches the house rule that complex/multi-step editors are full-page (wizards), not SidePanels.
2. Right SidePanel editor — matches the add/edit-form house rule but cramps multi-step + nested condition trees. Rejected: definitions are inherently multi-step.

### The how (decided) — incorporates builder-check findings
- **Menu / placement:** add to `CORE_MENU` in `easybiz/core/iam/service.py`, after Policies:
  `{"label": "Workflows", "route": "/workflows", "permission": "core.workflow.manage"}`.
  `menu_for` filters it by permission and returns a flat list tagged `module:"core"`; the shell's `menuToNav` groups core items into the **Company** section, so confirm `/workflows` lands there in the nav rendering (frontend-only concern, not a backend guarantee).
- **Permission (corrected):** `core.workflow.manage` is **already** registered in `easybiz/core/kernel/core_permissions.py` and seeded to the `Permission` table on lifecycle init — so it is already grantable/assignable; there is **no** "register the permission" work. Only the owner's `*` grants it today. To give a non-owner admin access, add a **data migration in the hr module** (mirroring `easybiz/modules/hr/migrations/0019_hr_role_reads.py`) that `get_or_create`s `RolePermission(hr_admin, "core.workflow.manage")`. This must be a migration, not a manifest role grant — the manifest validator forbids a module role from referencing a permission the module doesn't declare (a core.* perm), per 0019's own note.
- **Backend additions (small):**
  - `GET /api/core/workflow/definitions/{id}` → `DefinitionOut`, gated by `core.workflow.manage`, for deep-linking the editor. `queries.get_definition` returns `dict | None`, so **raise a 404 (WorkflowError) on None** (like `get_request`) — never return None into the `DefinitionOut` response.
  - hr data migration granting `core.workflow.manage` to `hr_admin` (above).
- **ConditionBuilder reuse (corrected):** `ConditionBuilder` hard-codes `ROOTS = ['subject','resource','context']` and an `emptyLeaf()` default of `resource.id`, but a workflow step is evaluated as `evaluate_condition(step.condition, {"context": context})` — **only `context` is in scope**; subject/resource paths silently never match. So **parameterize `ConditionBuilder`** with optional `allowedRoots` + `defaultLeaf` props (defaulting to today's policy behavior, so Policies is untouched), and the workflow editor passes `allowedRoots={['context']}` + a `context.*` default leaf.
- **Frontend:**
  - Routes: `/workflows` (list), `/workflows/new`, `/workflows/:id` (editor), registered in `app/routes.tsx` with **static imports** matching the existing peers (routes.tsx does NOT use `React.lazy` — ignore any "lazy-loaded" phrasing).
  - Data module `routes/workflows/workflowAdmin.ts` wrapping the generated hooks (`useEasybizCoreWorkflowApiListDefinitions`, `...GetDefinition` [exists only after the new endpoint + regen], `...CreateDefinition`, `...UpdateDefinition`, `...DeleteDefinition`). Named `workflowAdmin.ts` to avoid the case-insensitive-FS collision with `Workflows.tsx`.
  - `Workflows.tsx` (list): `DataGrid` — columns Request type, Name, Steps (count), Status (StatusChip). "New workflow" in the DataGrid `actions` slot (house rule). Row click → `/workflows/:id`. Activate/deactivate toggle + Delete (confirm; `Delete` = destroy).
  - `WorkflowEditor.tsx` (full page): definition fields (request type, name, Active, Auto-approve-when-no-step) + an ordered **Steps** editor. Each step: name; approver type (Select role / user / employee-manager / org-manager); **approver ref** — a role Select when type=role (send the role **name**), a user Select when type=user (send the user **UUID**), hidden otherwise; fallback role (role Select → role **name**); rule (all-of / any-of); min approvals (number); on-empty (block / skip); required-context keys (comma input); and a per-step **"Add routing condition"** toggle — off serializes `condition: {}` (engine treats falsy as always-applies), on reveals the parameterized `ConditionBuilder`. Run the builder's `validateCondition` before save so an invalid tree doesn't 422. Add/remove step; Save (POST or PUT) → back to list.
  - Pickers: no reusable picker components exist — build Selects from the `useRoles()` (roleAdmin.ts) and `useUsers()` (userAdmin.ts) list hooks.

### What's left to the builder
- Exact DataGrid column widths/filters, validation copy, and step-row visual grouping — follow `Policies.tsx` / `Settings.tsx`.
- request-type as a plain input vs an input with a `<datalist>` of seeded types — builder's call (free text is fine).

## Part B — Notification settings tabs

### Goal
Reduce scrolling on `/notifications` by grouping its five cards into tabs, no logic change.

### The how (decided)
Wrap the existing cards in `@easybiz/ui`'s `Tabs` / `TabsList` / `TabsTrigger` / `TabsContent`:
- **Channels** — Email channel card (room for SMS/Slack later).
- **Templates** — Templates card.
- **Webhooks** — Webhooks card.
- **Schedules** — Timezone + Schedules cards (schedules are computed in the tz, so they belong together).

Default to the Channels tab. No data/logic changes — the hooks and handlers stay; only the JSX wrapping moves. Keep `PageLayout breadcrumb={['Company','Notifications']}`.

## Testing
- **Backend:** `GET /definitions/{id}` returns a definition and raises 404 on a missing id; the hr migration grants `core.workflow.manage` to `hr_admin` (and is idempotent); `menu_for` includes Workflows for a `core.workflow.manage` holder and omits it otherwise.
- **Frontend:** list renders a row per definition with the right columns; "New workflow" + row-click navigate to the editor; editor saves create/update with the exact StepIn payload, including (a) a step with the condition toggle **off** serializing `condition: {}`, and (b) a step with it **on** serializing a `context.*` `ConditionBuilder` tree; approver_ref sends a role **name** for type=role and a user **UUID** for type=user; delete removes; activate/deactivate toggles `is_active`. `ConditionBuilder` still defaults to subject/resource/context when no `allowedRoots` prop is passed (Policies unaffected). Notifications: the four tabs render and switch; each card appears only under its own tab.
