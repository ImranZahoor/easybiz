# Migrate Timesheets + Leave Approvals onto the Workflow Engine — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Timesheets and leave approvals run through `easybiz.core.workflow`; the engine routes to the submitter's manager (role fallback), and a `WorkflowHandler` applies the domain effect in the decision transaction, preserving today's events.

**Architecture:** Submit → `workflow.submit(request_type, …, context)`; outcome → module `WorkflowHandler` (reloads the entity, applies the effect, re-publishes the exact old event). Default definitions seeded for new AND existing tenants. Review screens move to the workflow task API.

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, PostgreSQL; React 18 + TS + orval.

**Spec:** `docs/superpowers/specs/2026-12-19-approvals-migration-design.md` (incl. builder-check resolutions). Engine: `docs/superpowers/specs/2026-12-19-workflow-engine-design.md`.

## Global Constraints

- One approval mechanism only — the old `approve_entry/reject_entry` (timesheets) and `approve_leave/reject_leave` (hr) commands + endpoints are **removed** in the same change (keep `cancel_leave`, keep `_apply_approval` for `requires_approval=False` leave + the leave handler).
- Default definitions: step 1 `employee_manager` (`on_empty=skip`) → step 2 role (`timesheets_approver` / hr leave-approver role), `all_of`. Seeded for existing tenants via a data migration + for new tenants via module `seed_defaults`.
- Handlers reproduce the **exact** prior event payloads + audit rows; `context` is display-only; `reviewed_by`/`decided_by` = most-recent `acted_at` among APPROVED tasks.
- Leave `submitted_by = employee.user_id`; unlinked employee → fail-closed block.
- Migrated screens: approve/reject only. `require_reject_reason` enforced in the reject handler.
- House style; backend tests on real PostgreSQL.

## Review Focus

- No entry/leave approvable twice or by both mechanisms (old paths gone). (T2/T3)
- Existing tenants get default definitions (no fail-open auto-approve). (T2)
- Handler in decision txn: leave-validator failure rolls back the approval, no partial debit. (T3)
- Event payload + audit parity with the old code. (T2/T3)
- SoD (submitter≠approver) via the engine; no-manager → role fallback, not a permanent block. (T2/T3)
- FE: each screen shows only its request_type and acts correctly. (T4)

---

## Task 1: Engine API — expose context/entity_id + request_type filter

**Files:** `easybiz/core/workflow/schemas.py`, `queries.py`, `api.py`; verify `easybiz/core/api/__init__.py` maps `DomainError`. Test: extend `tests/test_workflow_reference.py`.

**Interfaces:** `TaskOut` += `request_type` (already), `context: dict`, `entity_type`, `entity_id`; `my_tasks(user_id, request_type=None)` filters; `GET /my-tasks?request_type=` param. `RequestOut` already has entity fields; add `context`.

- [ ] Step 1: Failing test — `my-tasks?request_type=hr.leave` returns only that type, and a task row includes `context` + `entity_id`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement schema + query filter + endpoint param; confirm `DomainError` → HTTP status on `/tasks/{id}/act` (add to the global handler if missing).
- [ ] Step 4: Run → PASS + `tests/test_workflow_actions.py`.
- [ ] Step 5: Commit `feat: workflow my-tasks context + request_type filter`

---

## Task 2: Timesheets migration (BE)

**Files:** `easybiz/modules/timesheets/handlers.py` (new), `seed.py` (new), `commands.py`, `api.py`, `manifest.json` (role `timesheets_approver` + events unchanged); data migration `easybiz/core/workflow/migrations/` (or timesheets) to seed existing tenants. Test: `tests/test_timesheets_approval_workflow.py` (new); update `tests/test_timesheets_review_api.py`.

**Interfaces:** `TimesheetsApprovalHandler` (register_handler `"timesheets.entry"`): `on_approved` reloads `Entry`, sets APPROVED + reviewed_by/at/note from the final approved task, `audit.record`, publishes `timesheets.entry.approved`; `on_rejected` → REJECTED (+ require_reject_reason) + event. `submit_entry` → persists SUBMITTED then `workflow.submit("timesheets.entry", entity_type="timesheets.entry", entity_id=entry.id, submitted_by=user_id, context={hours, work_date, project_code, employee_name})`. Remove `approve_entry/reject_entry` + their endpoints + `_review`. `seed_defaults` seeds the default definition. Data migration seeds it for existing tenants.

- [ ] Step 1: Failing tests — submitting an entry opens a workflow request to the manager; approving via `workflow.act` sets the entry APPROVED + publishes `timesheets.entry.approved`; rejecting sets REJECTED; submitter can't approve own; no-manager falls back to the role; the old `/approve` endpoint is gone (404/405).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement handler/seed/submit rewire/removals + data migration.
- [ ] Step 4: Run → PASS + regression `tests/test_timesheets_*.py`.
- [ ] Step 5: Commit `feat: migrate timesheets approvals onto the workflow engine`

---

## Task 3: Leave migration (BE)

**Files:** `easybiz/modules/hr/handlers.py` (add), `seed.py`, `commands.py`, `api.py`. Test: `tests/test_leave_approval_workflow.py` (new); update leave tests.

**Interfaces:** `LeaveApprovalHandler` (register_handler `"hr.leave"`): `on_approved` reloads `LeaveRequest`, runs approve-phase validators, debits balance (today's `_apply_approval`), sets decided_by/at, publishes `hr.leave.approved` (exact payload); `on_rejected` → rejected + event. `create_leave`: for `requires_approval` types, persist PENDING then `workflow.submit("hr.leave", entity_id=leave.id, submitted_by=employee.user_id, context={working_days, start_date, end_date, leave_type_code, employee_name})`; keep direct `_apply_approval` for non-approval types; unlinked employee → block. Remove `approve_leave/reject_leave` + endpoints (keep `cancel_leave`). Seed default definition (+ existing-tenant data migration, shared helper).

- [ ] Step 1: Failing tests — approval-required leave opens a workflow request; approve debits balance once + publishes `hr.leave.approved`; a validator failure at approval rolls back (no debit, stays pending); non-approval leave still auto-applies; file-for-another routes to the employee's manager; cancel still works; old `/approve` endpoint gone.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Run → PASS + regression `tests/test_hr_leave*.py tests/test_hr_probation_leave.py`.
- [ ] Step 5: Commit `feat: migrate leave approvals onto the workflow engine`

---

## Task 4: Frontend — review screens onto the workflow task API

**Files:** rewrite `frontend/apps/shell/src/routes/timesheets/ReviewQueue.tsx` + `hrms/LeaveInbox.tsx` (+ their data hooks); retire the old approve/reject hooks + list endpoints usage; regen `@easybiz/api-client`. Test: update `ReviewQueue.test.tsx`, `LeaveInbox.test.tsx`.

**Interfaces:** each screen lists `useWorkflowMyTasks({ request_type })`, renders rows from `task.context`, and Approve/Reject call `useWorkflowActOnTask`. Remove `useApproveEntry/useRejectEntry/useApproveLeaveRequest/useRejectLeaveRequest`.

- [ ] Step 1: Failing test — ReviewQueue lists workflow tasks for `timesheets.entry` and Approve calls act with `approve`; LeaveInbox same for `hr.leave`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Refresh schema + orval generate; rewrite the two screens; fix any MeOut-style fixture churn.
- [ ] Step 4: Run → PASS + `bun run --filter @easybiz/shell typecheck`.
- [ ] Step 5: Commit `feat: review screens use the workflow task API`

---

## Self-review

- **Spec coverage:** engine API add (T1); timesheets BE + seed + data-migration (T2); leave BE + validators/debit + seed (T3); FE rewrite (T4). In-flight item backfill folded into the data migration (opens definitions; existing submitted items re-submit — acceptable, noted).
- **Type consistency:** `WorkflowHandler.on_approved/on_rejected(request)` implemented by both handlers; `workflow.submit(...)` call shape identical in both features; `TaskOut.context` (T1) consumed by FE (T4).
- **Review Focus → tests:** double-approval impossible (T2/T3), existing-tenant seeding (T2), handler-rollback (T3), event parity (T2/T3), SoD + fallback (T2/T3), per-type FE (T4). Pinned.
- **Security review** the branch (SoD, fail-closed, no double-path) in the final whole-branch review.
