# Migrate Timesheets + Leave Approvals onto the Workflow Engine — Design

**Status:** Design, pending approval. Fast-follow to the Workflow engine (Dep #3, merged).

**Date:** 2026-12-19

## Intent & why

The workflow/approval engine (`easybiz.core.workflow`) is now the ERP's single approval subsystem. Timesheets and leave still use their own bespoke approve/reject flows. This migrates both onto the engine so there is one approval mechanism, one inbox, and one audit trail — and so the pattern is proven on real features before Payroll adds its own.

Today both are **permission-gated, any-qualified-approver**: a timesheet reviewer needs `timesheets.entry.approve` + passes the `approval_limit` ABAC check (by hours) + isn't the submitter; leave needs `hr.leave.approve`. The engine instead routes to **named approvers**.

## Decisions (settled)

- **Default approver = the submitter's manager** (`employee_manager` step) for both `timesheets.entry` and `hr.leave`. Matches the existing MSS "My team" / "Leave inbox" screens. Tenants can reconfigure per request-type in the workflow admin.
- **Drop the timesheets `approval_limit`** — the manager step is the control; the per-approver hours limit is retired for timesheets (the `approval_limit` subject attribute stays for any other use; amount-routing via step conditions is the engine's replacement if ever needed).
- **Engine owns the decision; a `WorkflowHandler` applies the domain effect** in the approval transaction and preserves the existing events (`timesheets.entry.approved/rejected`, `hr.leave.approved` — payroll/consumers rely on these).

## How it works

**Submit → workflow.** On submit, the feature calls `workflow.submit(request_type, entity_type, entity_id, submitted_by, context)` with a `context` carrying both routing and **display** fields (so one inbox can render rich rows):
- `timesheets.entry`: `{hours, work_date, project_code, employee_name}`.
- `hr.leave`: `{working_days, start_date, end_date, leave_type_code, employee_name}`.

**Outcome → handler (in the decision txn).**
- `TimesheetsApprovalHandler.on_approved`: set the entry `APPROVED`, `reviewed_by` = the final approved task's `acted_by`, `reviewed_at`, `review_note` = that task's comment; publish `timesheets.entry.approved`. `on_rejected`: `REJECTED` + event.
- `LeaveApprovalHandler.on_approved`: run the approve-phase leave validators, debit the balance (today's `_apply_approval` logic), set `decided_by`/`decided_at`, publish `hr.leave.approved`. `on_rejected`: mark rejected + event. (A validator failure raises → the approval transaction rolls back → the request stays pending and the approver is shown the error — fail-closed.)

**Default definitions** seeded per tenant (create-missing-only) via each module's seed hook: one `employee_manager` step, `all_of`, `on_empty=block`.

**Old paths removed.** The bespoke `approve_entry/reject_entry` (timesheets) and `approve_leave/reject_leave` (hr) commands + endpoints are removed; `cancel_leave` stays (cancellation isn't an approval). Reviewers now act through the workflow task API.

## Frontend

- **One approvals surface:** the existing `ReviewQueue` (timesheets) and `LeaveInbox` (hr) screens are repointed to `GET /api/core/workflow/my-tasks` filtered by `request_type`, rendering each row from the task's request `context`, with Approve/Reject/Return/Delegate calling `POST /api/core/workflow/tasks/{id}/act`. Rich per-item detail comes from `context` (no extra joins).
- Client regen picks up the workflow hooks. The submit flows (create draft → submit) are unchanged on the surface; only the *review* side moves.

## Non-goals / anti-goals

- No change to how entries/leave are **created or submitted** by the employee (only the approval routing changes).
- `cancel_leave` and leave **balance accrual** are untouched.
- Not building a brand-new generic approvals page (reuse the two existing screens); a unified inbox can come later.
- **Anti-goal:** no window where an entry/leave can be approved by *both* the old path and the engine — the old approve endpoints are removed in the same change.

## Open questions for the author

1. **Leave validator timing** — run the "sufficient balance" check at **submit** (reject early, before a workflow request exists) in addition to the handler's approve-phase check? (Recommend: yes — validate at submit for a fast, clear rejection; the handler re-checks at approval for correctness.)
2. **In-flight items at migration** — any entries/leave already in `submitted`/`pending` when this ships won't have a workflow request. Recommend a one-off: on deploy, leave existing submitted items to be re-submitted, OR a data migration that opens workflow requests for them. (Recommend: a management command that opens requests for currently-submitted items, run once per tenant.)

## Builder-check resolutions

- **Fail-open on existing tenants is closed by a data migration.** A data migration (runs per-schema under django-tenants) seeds the default definitions for all existing tenants; module `seed_defaults` also calls `register_default_definitions` for future enables. Timesheets gains a `seed.py`.
- **Default definitions use a manager→role fallback** (both features): step 1 `employee_manager` with `on_empty=skip` → step 2 a seeded approver **role** (`timesheets_approver` / reuse `hr`'s leave-approver role), so no manager / HR-off never permanently blocks. New role `timesheets_approver` seeded in the timesheets manifest.
- **Handlers reload the entity and reproduce the EXACT old event payloads + audit rows** (`timesheets.entry.{approved,rejected}` with `project_id` etc.; `hr.leave.approved` with `working_days`, dates, etc.). `context` is display-only. `reviewed_by`/`review_note` (and leave `decided_by`) come from the most-recent `acted_at` among the step's APPROVED tasks (well-defined for multi-approver too).
- **Leave `submitted_by` = the employee's `user_id`** (not the acting admin). An unlinked employee (no user) → fail-closed block. `create_leave` keeps its direct `_apply_approval` path for `requires_approval=False` leave types; only approval-required leave goes through `workflow.submit`.
- **Migrated screens use approve/reject only** (as today) — RETURN/delegate are deferred, sidestepping the engine's no-return-callback gap (the entity would otherwise orphan). `require_reject_reason` is enforced inside the reject handler.
- **Engine API exposes `context` + `entity_id` on `TaskOut`/`RequestOut`, and `my-tasks` gains a `request_type` filter** — needed before FE regen so the review rows render and each screen shows only its own type.
- **`DomainError` must map to its HTTP status on `/tasks/{id}/act`** (so a leave-validator 422 reaches the approver, not a 500) — verify the global ninja handler covers `DomainError`, not just `WorkflowError`.
- **FE is a rewrite** of `ReviewQueue` + `LeaveInbox` onto the workflow task API (losing bulk-select + approval-limit denial UX); the old list endpoints (`reviewable_entries`, `pending_leave_requests`) and hooks are retired. Client regen required (expect incidental churn).

## Slices (for the plan)

1. **Timesheets migration (BE + FE)** — `TimesheetsApprovalHandler` + default definition + `submit_entry` → `workflow.submit`; remove old approve/reject; `ReviewQueue` → workflow tasks; tests + golden.
2. **Leave migration (BE + FE)** — `LeaveApprovalHandler` (validators + balance debit) + default definition + `create_leave`/submit → `workflow.submit`; remove old approve/reject (keep cancel); `LeaveInbox` → workflow tasks; tests.
3. **In-flight backfill command** (if chosen in Q2) — `open_workflow_for_pending` management command.

## Review focus (for the plan)

- No entry/leave can be approved twice or by both mechanisms (old paths fully removed).
- Handler runs in the decision txn; a leave-validator failure rolls back the approval (no partial debit).
- SoD: a submitter can't approve their own entry/leave (engine enforces; the old "cannot review your own" check is subsumed).
- Events still fire identically (payroll's approved-hours + any consumers unaffected).
- Submitter with no manager → fail-closed (blocked, visible) rather than silently approved.
- FE: review screens show the right items per request_type and act correctly.
