# Workflow / Approval Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A generic, configurable, cross-module approval engine: modules submit approvable actions; the engine routes them through tenant-defined steps (ABAC-condition routing, maker≠checker), collects decisions, and calls the module back synchronously on the outcome.

**Architecture:** A core TENANT app `easybiz.core.workflow`. `WorkflowDefinition`+`WorkflowStep` (routing config) and `ApprovalRequest`+`ApprovalTask` (instances). `service.submit()/act()/register_handler()`. Routing reuses `iam.policy.evaluate_condition`; approvers resolve via roles, users, the submitter's manager chain (`EmployeeProvider.manager_chain`), and org-unit managers; outcomes fire a synchronous `WorkflowHandler` in the decision transaction; F9 notifies; numbering numbers each request.

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, PostgreSQL; pytest on real PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-12-19-workflow-engine-design.md` (incl. builder-check resolutions). Program: `docs/superpowers/specs/2026-12-19-payroll-program-overview.md`.

## Global Constraints

- Core TENANT app `easybiz.core.workflow`; tables `wf_` prefix; add to `TENANT_APPS`.
- Reuse `easybiz.core.iam.policy.validate_condition`/`evaluate_condition`; an empty/None step condition is always-true (never passed to either). Routing env = `{"context": request.context}`; threshold steps use ordering ops; modules put native numbers in `context`.
- **Fail-closed:** a step resolving to no eligible approver leaves the request `pending`/blocked + admin notification; never auto-approve. Per-step `on_empty` (`block` default | `skip`).
- SoD: the submitter is excluded from every resolved approver set and can never act on their own request; `delegate_to` can be neither the submitter nor self-approving.
- `act()` runs under `select_for_update` on the `ApprovalRequest`, re-checking status/`current_order` under the lock.
- Handler registry is a module-global dict (like notification kinds) with a `_reset_workflow_handlers` autouse conftest fixture; registration is push-based from modules (`handlers.py` → `register_handler`), core never imports module code.
- Request numbers use numbering **fast** mode (`register_defaults`, `gapless=False`). Decision-path notifications use async `notify()` only (transactional), never `send_tenant`.
- `core.workflow.manage` added to `kernel/core_permissions.py`. House style; real-PostgreSQL tests.

## Review Focus

- SoD holds across all four approver sources + delegate. (T2/T3)
- Fail-closed: empty approver set (empty role, no manager, only-submitter, provider absent) blocks, not skips, unless `on_empty=skip`. (T2)
- Routing: false condition → step not applicable; amount/dept/grade thresholds pick the right step; no-applicable-step path honors `auto_approve_when_no_step`. (T2)
- `any_of`(min_approvals)/`all_of` satisfaction; advance only when satisfied; reject short-circuits; stale sibling tasks → skipped. (T3)
- Terminal handler runs in the decision transaction; a handler exception rolls the approval back (no half-approved state). (T3)
- Idempotency/concurrency: acting on a non-pending task or decided request → clean 409; concurrent approvals serialize via the row lock. (T3)
- Tenant isolation; manager-chain cycle safety. (T2)

---

## Task 1: Definitions + steps + admin API

**Files:** create `easybiz/core/workflow/{__init__,apps,models,service,commands}.py` + `migrations/0001_initial.py`; modify `config/settings.py` (TENANT_APPS), `easybiz/core/kernel/core_permissions.py`; create `easybiz/core/workflow/api.py` (+ register the router where core routers are mounted); `easybiz/core/workflow/schemas.py`. Test: `tests/test_workflow_definitions.py`.

**Interfaces:**
- App label `workflow`. `WorkflowDefinition` (`wf_definition`): `request_type` (CharField), `name`, `is_active` (bool), `auto_approve_when_no_step` (bool, default False); partial unique (`request_type` where `is_active`). `WorkflowStep` (`wf_step`): `definition` FK, `order` (int), `name`, `condition` (JSONField, default dict), `approver_type` (`role|user|employee_manager|org_manager`), `approver_ref` (CharField blank), `rule` (`any_of|all_of`, default `all_of`), `min_approvals` (int default 1), `on_empty` (`block|skip`, default `block`).
- `commands.set_definition(...)`, `add_step/update_step/remove_step`, `register_default_definitions(specs)` (create-missing-only); step conditions validated via `iam.policy.validate_condition` (skip when empty).
- `GET/POST/PUT/DELETE /api/core/workflow/definitions[/{id}]` + step sub-routes, `auth=perm("core.workflow.manage")`.

- [ ] **Step 1: Failing tests** — create a definition with steps; one-active-per-request_type constraint rejects a second active; a bad condition tree is rejected; `register_default_definitions` creates missing and never overwrites; admin endpoints 403 without `core.workflow.manage`.
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_workflow_definitions.py -q`
- [ ] **Step 3: Implement** app + models + migration + TENANT_APPS + core permission + commands + admin API.
- [ ] **Step 4: Run → PASS**, plus `uv run pytest tests/test_hr_manifest.py -q` (permission catalog unaffected).
- [ ] **Step 5: Commit** `feat: workflow definitions + steps + admin API`

---

## Task 2: Submit + routing + approver resolution + tasks

**Files:** modify `easybiz/core/workflow/{models,service}.py`; `easybiz/core/contracts.py` (+`EmployeeProvider.manager_chain`, bump 1.2.0), `easybiz/modules/hr/providers.py` (+manager_chain impl, register 1.2.0), `easybiz/modules/hr/manifest.json` (provides 1.2.0), `easybiz/modules/hr/queries.py` (cycle-safe upward chain); `tests/conftest.py` (`_reset_workflow_handlers`). Test: `tests/test_workflow_submit.py`.

**Interfaces:**
- `ApprovalRequest` (`wf_request`): `id`, `number`, `request_type`, `entity_type`, `entity_id` (UUID), `submitted_by` (UUID), `context` (JSON), `status` (`pending|approved|rejected|returned|cancelled`, default pending), `current_order` (int null), `created_at`, `decided_at` (null). `ApprovalTask` (`wf_task`): `id`, `request` FK, `step_order`, `step_name`, `assignee_id`, `status` (`pending|approved|rejected|returned|skipped`), `acted_by` null, `acted_at` null, `comment`, `delegated_to` null.
- `WorkflowHandler` Protocol (`on_approved(request)`, `on_rejected(request)`); `register_handler(request_type, handler)` + module-global registry; `_reset_workflow_handlers` conftest fixture.
- `EmployeeProvider.manager_chain(user_id, levels) -> list[UUID]` (approver user-ids up the submitter's `Employee.manager_id` chain, cycle-safe; shorter chain → shorter list).
- `service.submit(request_type, *, entity_type, entity_id, submitted_by, context) -> ApprovalRequest` — in `transaction.atomic()`: pick the active definition; the first step whose condition applies (in order) becomes `current_order`; resolve+SoD-filter assignees; if empty → `on_empty` (block: leave pending, no tasks, admin audit; skip: try the next applicable step); create the request (+ `numbering.next_number("workflow_request")`) and that step's tasks. No definition / no applicable step → `auto_approve_when_no_step` ? approve (call handler — deferred to T3 wiring; here set approved) : pending with no tasks (logged).
- `service.resolve_assignees(step, request) -> list[UUID]` and `service.my_tasks(user_id)`.

- [ ] **Step 1: Failing tests** — submit creates a request (numbered) + tasks for the first applicable step; an amount-threshold condition selects the right step and skips the inapplicable one; SoD removes the submitter from a role set; fail-closed: a step resolving only to the submitter (or an empty role, or no manager) leaves the request `pending` with no tasks (NOT approved); `on_empty=skip` advances to the next applicable step; `employee_manager` resolves via `manager_chain` (level per step); `org_manager` resolves the submitter's org-unit manager; `auto_approve_when_no_step=True` with no steps → `approved`; `my_tasks` returns only the caller's pending tasks; two tenants are isolated.
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_workflow_submit.py -q`
- [ ] **Step 3: Implement** models + migration, `manager_chain` (HR + contract/manifest 1.2.0), handler registry + conftest fixture, `submit`/`resolve_assignees`/`my_tasks`.
- [ ] **Step 4: Run → PASS**, plus `uv run pytest tests/test_hr_employee_pay_fields.py tests/test_timesheets_hr_integration.py -q` (EmployeeProvider consumers still green).
- [ ] **Step 5: Commit** `feat: workflow submit + routing + approver resolution + tasks`

---

## Task 3: Actions, outcomes, notifications + reference integration

**Files:** modify `easybiz/core/workflow/{service,api,schemas}.py`; create `easybiz/core/workflow/kinds.py` (notification kinds) wired via `apps.ready`/import; a reference handler (in `easybiz/modules/demo/` or a test-only handler). Test: `tests/test_workflow_actions.py`, `tests/test_workflow_reference.py`.

**Interfaces:**
- `service.act(task_id, actor_id, decision, *, comment="", delegate_to=None) -> ApprovalRequest` — `select_for_update` the request; the actor must be the task assignee and the task/request `pending` (else `HrError`-style 409/403):
  - **approve**: mark task; step satisfied? (`all_of`: all tasks approved; `any_of`: `min_approvals` approved) → advance to next applicable step (new tasks + notify; mark leftover pending siblings `skipped`), or finalize `approved` → `handler.on_approved(request)` in-txn → `notify` submitter → `events.publish("workflow.request.approved", …)`.
  - **reject**: finalize `rejected` → `handler.on_rejected` in-txn → notify + event; mark pending siblings `skipped`.
  - **return**: `returned` → notify submitter.
  - **delegate**: set `assignee_id=delegate_to` (reject self/submitter), keep `pending`, record `delegated_to`, notify.
- Notification kinds `core.workflow.task_assigned` (→ assignees on creation/advance) + `core.workflow.decided` (→ submitter). Wire assignment-notify into `submit`/advance too.
- API: `GET /api/core/workflow/my-tasks`, `POST /api/core/workflow/tasks/{id}/act`, `GET /api/core/workflow/requests/{id}` (submitter/assignee/`core.workflow.manage`).
- Reference integration: a `WorkflowHandler` + default definition (amount-threshold step + `employee_manager` step) exercised by golden tests.

- [ ] **Step 1: Failing tests** — single-step approve → `approved` and `on_approved` ran (observe a handler side-effect) within the same txn; handler raises → approval rolled back (request stays `pending`, side-effect absent); reject → `on_rejected`; `all_of` needs every approver, `any_of` needs `min_approvals`; multi-step advance creates the next step's tasks and skips leftover siblings; return → `returned`; delegate reassigns (and rejects delegate==submitter); acting twice / on a decided request → 409; `task_assigned`/`decided` notifications emitted; reference golden: amount over threshold routes through both steps with SoD.
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_workflow_actions.py tests/test_workflow_reference.py -q`
- [ ] **Step 3: Implement** `act()` (+ locking, satisfaction, advance, terminal handler, event), notification kinds + wiring, task/request API, reference handler + default definition.
- [ ] **Step 4: Run → PASS**, plus `uv run pytest tests/test_workflow_definitions.py tests/test_workflow_submit.py -q` (whole engine green).
- [ ] **Step 5: Commit** `feat: workflow actions + outcomes + notifications + reference integration`

---

## Self-review

- **Spec coverage:** definitions/steps/admin ✓ (T1); submit/routing/approvers/tasks/fail-closed/manager_chain ✓ (T2); act/outcomes/handler/notifications/reference ✓ (T3). Timesheets/leave migration intentionally deferred (fast-follow).
- **Type consistency:** `WorkflowHandler.on_approved/on_rejected(request)` (T2 registry) called by `act` (T3); `submit(...)->ApprovalRequest` and `act(...)->ApprovalRequest`; `resolve_assignees(step, request)` shared by submit (T2) and advance (T3); `EmployeeProvider.manager_chain` (T2) consumed by `resolve_assignees`.
- **Review Focus → tests:** SoD + fail-closed (T2), routing/threshold (T2), satisfaction/advance/skip (T3), handler-in-txn rollback (T3), idempotency/concurrency 409 (T3), tenant isolation + cycle safety (T2). Pinned.
- **Proportion:** 3 tasks, each a testable layer; `act()`'s locking + satisfaction + in-txn handler is the core risk, carried by T3's tests incl. the handler-rollback case. Security-review the branch (SoD, fail-closed, maker≠checker) in the final whole-branch review.
