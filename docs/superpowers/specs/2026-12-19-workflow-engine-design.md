# Workflow / Approval Engine — Design

**Status:** Design, pending approval. Dependency #3 of the Payroll program (`2026-12-19-payroll-program-overview.md`).

**Date:** 2026-12-19

## Intent & why

One generic, configurable, cross-module approval engine for the whole ERP. A module submits an *approvable action* (a timesheet, a leave request, a pay run, a bank-account change); the engine routes it through tenant-configured steps — by amount, department, grade, or anything in the request context — resolves who approves each step, collects decisions (approve / reject / return-for-changes / delegate) with separation of duties, and on a terminal outcome calls the originating module back synchronously to apply its domain effect. Payroll needs multi-level-by-branch-and-amount approval with maker ≠ checker; rather than build that into Payroll, we build it once here and every module uses it.

Existing timesheets and leave approvals migrate onto this engine as a **fast-follow** (separate work, after this merges); until then they keep working untouched. This dependency ships the engine proven by a reference integration.

## Decisions (settled)

- **Synchronous handler capability:** each module registers a `WorkflowHandler` for its `request_type`; the engine calls `on_approved(request)` / `on_rejected(request)` in the **same transaction** as the final decision — immediate, transactional domain effect. (An event is also published for observers.)
- **Engine now, migrate timesheets/leave as a fast-follow.** This dependency builds the engine + a reference/demo integration; the two real migrations are tracked separately.
- **Approver sources (v1):** role, specific user, employee's line manager (via `Employee.manager_id`, multi-level by step), org-unit manager.
- **Routing reuses the existing ABAC condition evaluator** (`easybiz.core.iam.policy.evaluate_condition`) over the request context — no new rule language.
- **Numbering** (Dep #1) gives each request a human number.
- **Notifications** (F9) alert assignees on assignment and the submitter on outcome.

## Core model (`easybiz.core.workflow`, TENANT app, `wf_` tables)

- **`WorkflowDefinition`**: `request_type` (unique key, e.g. `"timesheets.entry"`, `"hr.leave"`, `"payroll.run"`), `name`, `is_active`, `auto_approve_when_no_step` (bool). One active definition per request_type.
- **`WorkflowStep`**: `definition` FK, `order` (int), `name`, `condition` (JSON ABAC tree; empty = always applies), `approver_type` (`role|user|employee_manager|org_manager`), `approver_ref` (role name / user id; blank for manager types), `rule` (`any_of|all_of`), `min_approvals` (int, for `any_of`, default 1).
- **`ApprovalRequest`**: `id`, `number` (numbering), `request_type`, `entity_type`, `entity_id` (UUID ref to the approvable), `submitted_by`, `context` (JSON env for routing + display), `status` (`pending|approved|rejected|returned|cancelled`), `current_order`, `created_at`, `decided_at`.
- **`ApprovalTask`**: `id`, `request` FK, `step_order`, `step_name`, `assignee_id`, `status` (`pending|approved|rejected|returned|delegated|skipped`), `acted_by`, `acted_at`, `comment`, `delegated_to`.

## Service API (`easybiz.core.workflow.service`)

- **`register_handler(request_type, handler)`** — in-process registry (like notification kinds); `handler` satisfies `WorkflowHandler` Protocol (`on_approved(request)`, `on_rejected(request)`). Registered at import via each module's `providers`/`handlers`.
- **`register_default_definitions(specs)`** — create-missing-only seed of a default definition + steps for a request_type (module seed hook).
- **`submit(request_type, *, entity_type, entity_id, submitted_by, context) -> ApprovalRequest`** — load the active definition; evaluate step conditions against `context` to find applicable steps; create the request (+ number) and the tasks for the first applicable step (resolving assignees, excluding the submitter for SoD); notify assignees. If no definition or no applicable steps → auto-approve (when `auto_approve_when_no_step`) by calling `on_approved` immediately, else leave pending with no tasks (misconfiguration guard logs).
- **`act(task_id, actor_id, decision, *, comment="", delegate_to=None)`** — the actor must be the task's assignee (or its delegate); decisions:
  - **approve**: mark the task; if the step is satisfied (`any_of`: `min_approvals` reached; `all_of`: all tasks approved) advance to the next applicable step (create its tasks + notify) — or, if none remain, set the request `approved`, call `handler.on_approved(request)` **in this transaction**, notify the submitter, publish `workflow.request.approved`.
  - **reject**: request `rejected` → `handler.on_rejected(request)` in-txn, notify submitter, publish `workflow.request.rejected`.
  - **return**: request `returned` to the submitter (notify); the submitter may resubmit (fresh cycle).
  - **delegate**: reassign the task to `delegate_to` (notify); `delegate_to` must not be the submitter.
- **Queries:** `my_tasks(user_id)` (pending tasks assigned to a user), request + task detail.

### Approver resolution
`role` → users holding the role (via iam); `user` → `[approver_ref]`; `employee_manager` → the submitter's manager chain, climbing one level per successive `employee_manager` step (via `EmployeeProvider`/`Employee.manager_id`); `org_manager` → the manager of the submitter's org unit. The submitter is always removed from the resolved set (SoD); a step that resolves to an empty set (only the submitter, or no manager) is **skipped** with an audit note (configurable escalation later).

## API

- **Admin** (`core.workflow.manage`): CRUD `WorkflowDefinition` + `WorkflowStep`; list request_types with registered handlers.
- **Tasks** (authenticated): `GET /workflow/my-tasks`; `POST /workflow/tasks/{id}/act` (approve/reject/return/delegate) — authorization is *being the assignee*, not a permission; `GET /workflow/requests/{id}` (submitter, assignees, or `core.workflow.manage`).
- A module never exposes approval endpoints itself; it calls `service.submit(...)` and implements a `WorkflowHandler`.

## Non-goals / anti-goals

- No migration of timesheets/leave in this dependency (fast-follow).
- No parallel *cross-step* graphs/DAGs — steps are ordered; "parallel" means multiple approvers *within* one step (`all_of`/`any_of`). No loops/escalation-timers in v1 (deferred).
- No per-step SLA timers, reminders, or auto-escalation yet (deferred).
- **Anti-goals:** the submitter can never be an approver of their own request; a finalized request's decisions are immutable (audit); no cross-tenant visibility.

## Reference integration (proves the pattern, ships in Dep #3)

A `demo`-module (or a dedicated test) `WorkflowHandler` + default definition exercising: amount-threshold routing, an `employee_manager` step, SoD, and the synchronous callback — with golden tests. No real module behavior changes.

## Builder-check resolutions

- **Empty-approver step is FAIL-CLOSED by default (security).** If a step resolves to no eligible approver (role/manager empty, only-the-submitter after SoD, or the HR/org provider isn't enabled), the request stays **`pending` and blocked** with an audit record + an admin notification — it is **never silently skipped/approved**. A per-step `on_empty` override (`block` default | `skip`) allows an intentional skip. This matters for payroll maker≠checker: a missing checker must not auto-pass an amount. (A missing `EmployeeProvider`/org provider is fetched with `optional=True` → treated as empty → block, not an error.)
- **`EmployeeProvider` gains a cycle-safe `manager_chain(user_id, levels) -> list[UUID]`** (returns approver *user ids* up the submitter's `Employee.manager_id` chain), since `EmployeeInfo` exposes no manager link today. Additive → `EmployeeProvider` 1.2.0 (contract + manifest + register bump). Implemented in HR.
- **Manager-chain semantics: climb from the SUBMITTER.** The k-th `employee_manager` step resolves the k-th manager above the submitter (predictable, order-independent of who approved earlier steps). Chain shorter than the step index → empty → fail-closed per above.
- **`act()` locks the request row** (`select_for_update` on `ApprovalRequest`) and re-checks request/task status + `current_order` under the lock, so concurrent approvers on an `all_of` step, step-advance, and double-decision/already-terminal all serialize safely (idempotent: acting on a non-pending task or decided request → clean 409).
- **Empty/None step condition = always-true** (never passed to `validate_condition`/`evaluate_condition`). Routing env is `{"context": request.context}`; only `context.*` paths are meaningful. Threshold steps use ordering ops (`gt/gte/lt/lte`, which coerce numeric strings); modules put native numbers in `context`. A var that resolves MISSING makes the condition False → the step does not apply (documented; step authoring should be validated).
- **Delegate keeps one task:** update `assignee_id` (stays `pending`), record `delegated_to` for audit — no separate `delegated` terminal task; `delegate_to` must be neither the submitter nor produce a self-approval.
- **On advance/terminal, still-`pending` sibling tasks are marked `skipped`** so they leave `my_tasks`.
- **One active definition per request_type** enforced by a partial unique constraint (`request_type` where `is_active`), not just prose.
- **Request numbers use the fast numbering mode** (`gapless=False`, registered via `register_defaults`); `submit()` runs in `transaction.atomic()` regardless.
- **Decision-path notifications are transactional only** — use async `notify()` (writes in-app rows / enqueues deliveries in the same txn), never a synchronous `send_tenant` that could fire before a later rollback.
- **Handler registry** mirrors notification kinds (module-global dict); add a `_reset_workflow_handlers` autouse conftest fixture (save→clear→restore) for test isolation. Registration is push-based (a module's `handlers.py` calls `register_handler`), so core never imports module code.

## Slices (for the plan)

1. **Definitions + steps** — models, admin CRUD API, `register_default_definitions`, condition validation (reuse `iam.policy.validate_condition`).
2. **Submit + routing + tasks** — `ApprovalRequest`/`ApprovalTask` models, `WorkflowHandler` registry, `submit()` (condition eval + approver resolution + task creation + numbering + SoD + fail-closed empty handling), `my_tasks`. Includes extending `EmployeeProvider` with `manager_chain(user_id, levels)` (HR, contract 1.2.0) for the `employee_manager` source.
3. **Actions + outcomes** — `act()` (approve/reject/return/delegate, step advance, terminal handler callback in-txn, event), F9 notification kinds (assigned / decided), task + request API, and the reference integration with golden tests.

## Review focus (for the plans)

- SoD: a submitter can never be assigned or act on their own request, across all approver sources.
- Routing: a step whose ABAC condition is false is skipped; amount/dept/grade thresholds pick the right steps; no-applicable-step path behaves per `auto_approve_when_no_step`.
- `any_of` vs `all_of` step satisfaction (min_approvals), and advancing only when satisfied; a reject short-circuits.
- The terminal handler runs in the SAME transaction as the final approval — a handler error rolls back the approval (no half-approved state).
- Idempotency: acting twice on the same task, or on a task of an already-decided request, is rejected cleanly.
- Tenant isolation; manager-chain cycle safety (reuse the cycle-safe helper); empty-approver-set skip.
