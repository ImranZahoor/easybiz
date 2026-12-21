# Payroll Slice 2 — Run Lifecycle + Setup Admin + Screens — Design

**Status:** decisions settled; builder-check done (§9); awaiting user approval before planning.
**Epic:** Payroll (F2). Builds on Slice 1 (headless engine core, PR #168 merged).
**Depends on:** `hr` (EmployeeProvider, EmployeePayDetails), `core.workflow`, `core.numbering`, `core.events`, `core.iam`, `core.audit`.

## 1. Intent & why

Slice 1 is a headless engine: `engine.compute_payslip(employee, pay_group, period)` works in a test but there is no API, no UI, and no way to run payroll for a whole company or route it for approval. This slice makes payroll **operable and demonstrable in-app**: an admin configures pay setup, creates a pay run over a pay group for a period, the engine computes every member's payslip, the run is routed through **approval (maker ≠ checker)** on the existing workflow engine, then marked **paid** — emitting an event and producing downloadable bank-file + journal-summary exports. Everyone can view payslips (admins/approvers all; employees their own). A demo-seed command provides a realistic tenant for testing and client demos, with users across roles so the approval/SoD flow can be exercised.

The user chose **full scope** ("complete it", not in a hurry to test), explicitly asked for **seed data** (testing + client demo) and **seeded users across roles**.

## 2. Goals

- **Setup admin (CRUD):** Pay Components, Salary Structures (+ ordered components), Pay Groups, Employee Salaries — all gated by `payroll.*` permissions, SidePanel forms (structure editor full-page).
- **Component formula editing:** a text formula field **validated live** against the engine (`commands.validate_component`) with a palette of available variable names.
- **Pay run lifecycle:** `Draft → (submit) → Pending approval → Approved → Paid`; any non-approve outcome (reject/return/cancel) → back to Draft (re-editable). One approval step on the **generic workflow engine** (`payroll.run` request type), batch-level, SoD auto-excludes the submitter, `fallback_role` so it never dead-ends **when a non-submitter approver exists** (the demo seeds two approvers).
- **Mark paid:** transition to Paid, lock the run's payslips (immutable), emit `payroll.run.completed`, and expose downloadable **bank-file CSV** (employee + approved primary account + net) and **journal-summary CSV** (aggregate debit/credit by component kind).
- **Payslip views:** a document-style payslip view; an all-payslips list (admin/approver); an employee **"My payslips"** read-own list; the same document view reused.
- **Roles & demo users:** `payroll_admin`, `payroll_approver`; employee read-own via `payroll.payslip.read_own`. A demo-seed management command creates a realistic tenant + users across roles.

## 3. Non-goals (explicitly out of this slice)

Tax/statutory (gated on adviser-signed goldens), loans/advances + deduction cap, arrears/back-dated, min-wage top-up, attendance/piecework/contractors, benefits, **PII-at-rest encryption** (app-wide slice), server-side pagination (client paging, as elsewhere), a **visual/node formula builder** (deferred like the workflow-UI redesign), multi-step/parallel approval (one step now; more added later via the existing workflow-admin UI with **no code change**), payslip i18n/print-styling polish.

## 4. Anti-goals (must not happen)

- **Never recompute a paid run's payslips.** A paid run and its payslips are immutable; recompute is a draft-only action.
- **No salary in events, logs, or errors.** `payroll.run.completed` carries only `{run_id, pay_group_id, period_start, period_end, employee_count, status}` — no amounts, no per-employee data. The bank file (which contains accounts + net) is fetched only through a permission-gated, audited endpoint, never emailed or put on the event bus.
- **An approver cannot approve their own submitted run** (workflow SoD already enforces this; the UI hides Approve on own runs).

## 5. Constraints (binding)

- Money = `Decimal` `NUMERIC(19,4)`, `ROUND_HALF_UP`, pay-group currency step. Never float.
- **CQRS:** reads in `queries.py`, writes in `commands.py`; `PayrollError(DomainError)` with HTTP status; API endpoints gated by `auth=perm("payroll.…")`; DTOs as `…Fields`/`…In`/`Create…Params`/`…Out` (ninja `Schema`, `…Out.of(model)`).
- **Manifest** declares `permissions`, `roles`, `events.publishes`, `menu`. A role/menu may reference only module-owned perms; **`core.*` grants (and granting a payroll perm to the HR `hr_employee` role) go in a data migration** (`Role`/`RolePermission` via `apps.get_model`), mirroring `hr/migrations/0019` & `0025`.
- **Seed:** `payroll/seed.py` `seed_defaults()` is idempotent + seed-when-empty, registers the `payroll.run` default `WorkflowDefinition` via `workflow.register_default_definitions`; invoked by the enable-hook (`lifecycle._seed_module_defaults`) **and** a data migration (like `timesheets/0004`). **Demo data + demo users = a separate management command**, never an enable-hook (no tenant should get fake runs/users on enable; no precedent for enable-hooks creating users).
- **Handlers/providers auto-import:** `payroll/handlers.py` with `register_handler` + `@subscribe` is imported for side-effects by the registry — no `apps.ready()` needed.
- **Numbering:** PayRun gets a fast number (`payroll_run`); payslips a number via the numbering service (`payslip`) — gapless mode, since payslips are legal documents (plan lists them as gapless candidates).
- **Frontend:** screens under `apps/shell/src/routes/payroll/`; registered in `app/routes.tsx` + decorated in `app/menuToNav.ts` `ROUTE_META` (+ a PAYROLL group label/prefix set); nav itself is **server-driven** from the manifest `menu`. DataGrid **primary action in the `actions` slot**; add/edit = **SidePanel**, structure + run detail = **full-page**; payslip doc composed from `Card`/`DetailList`/`SectionHeading`. orval regen via `refresh-schema.sh` + `generate`, hooks wrapped in `payrollAdmin.ts`.
- **Process:** branch off main (`payroll-run-lifecycle`); native TDD on **real PostgreSQL** (no sqlite/mocks); **security review** before PR (salary reads, bank-file export, authz, SoD); no co-author/emoji on commits/PRs; user merges. House style: no module docstrings, terse one-line docstrings, minimal inline comments, imports at module top (incl. migrations), no underscore-prefix on new helpers, enums not string literals, DRY seed (single source).

## 6. Approaches considered

**(a) Operate via setup screens + run lifecycle + approval on the generic workflow engine — chosen.** Reuses the workflow engine, numbering, events, and the LeaveInbox approval UI pattern we already built; consistent with the rest of the ERP; adding steps later is config, not code.

**(b) Payroll-local bespoke approval (own approve/reject fields on PayRun).** Rejected: duplicates the workflow engine we built for exactly this, loses SoD/fallback/delegate/notifications, and contradicts the "single ERP-wide approval engine" decision.

**(c) Thin run-first (defer setup admin UI).** Rejected by the user — they chose full scope.

**Formula editing:** text + live validation + variable palette (chosen) vs a visual builder (deferred — its own slice, matching the workflow-UI-redesign deferral).

**"Mark paid":** status + event + CSV exports (chosen) vs status-only (rejected — demo can't show a payout file). Exports are generated **on demand** by a gated endpoint (no stored file, no object-storage dependency this slice).

## 7. The design (decided)

### 7.1 Data model (migration `0002`)

- **`PayRun`** (new): `id`, `number` (fast numbering `payroll_run`), `pay_group` FK, `period_start`, `period_end`, `status` (`PayRunStatus`: `draft`/`pending_approval`/`approved`/`paid`/`rejected`), `created_by` (UUID), `approval_request_id` (UUID, nullable — links to the workflow `ApprovalRequest`), aggregate `gross`/`total_deductions`/`net` (`NUMERIC(19,4)`), `employee_count`, `paid_at` (nullable), timestamps. Unique `(pay_group, period_start)`.
- **`Payslip`**: slice 1 already shipped `run_id` (UUID, nullable) and `status` (`PayslipStatus`, only `COMPUTED`). Convert `run_id` → a proper `pay_run` FK (drop the stray UUID); add `PayslipStatus.PAID`; add `number` (numbering `payslip`, gapless) **assigned at `mark_paid`, not at draft compute** — see §7.2. Existing unique `(employee_id, pay_group, period_start)` stays — one payslip per employee/group/period.
- **`EmployeeSalary`** gains `pay_group` FK (nullable) — an employee's salary assignment names the pay group they're paid in. **Run membership** = employees whose **effective** salary (same `effective()` latest-start-covering semantics the engine uses, at `as_of = max(period_start, hire_date)`) has `pay_group == run.pay_group`. `compute_run` re-asserts that match per employee so a membership row can't pull in a wrong-group salary.
- **`PaymentMethod`** enum (`bank_transfer` / `cash` / `cheque`), default `bank_transfer` ("mostly cashless"). Stored on `EmployeeSalary` (standing method) and **snapshotted onto `Payslip.payment_method`** at compute; an admin can override it on a draft-run payslip (e.g. pay a new joiner with no account in cash this period).

### 7.2 Run lifecycle (commands)

- `create_run(pay_group, period_start, period_end, actor)` → `PayRun` (draft, numbered via `payroll_run` fast). Guard unique `(pay_group, period_start)`.
- `compute_run(run, actor)` → **draft-only** (guarded); **per-employee savepoint** — for each member, `engine.compute_payslip(...)`, link `payslip.pay_run=run` (no payslip number yet); a member whose compute raises `PayrollError` is recorded as **failed/uncomputed**, not aborting the batch. Re-aggregate run totals over computed payslips. Idempotent (re-compute replaces payslips). Not all-or-nothing.
- `submit_run(run, actor)` → **draft-only** (this entity-status guard is the only double-submit protection, as timesheets relies on); **pre-checks block submit** if any member is uncomputed/failed **or is marked `bank_transfer` with no approved bank account** (cash/cheque members need no account — a joiner is simply paid cash). Then `workflow.submit("payroll.run", entity_type="payroll.run", entity_id=run.id, submitted_by=actor, context={pay_group_code, period_start, period_end, employee_count})` (no amounts); set `pending_approval`, store `approval_request_id`.
- **Outcome reconciliation (robust to every decision path):** a `sync_run_from_request(run)` helper reads the linked `ApprovalRequest.status` and sets run status — `APPROVED`→`approved`, `REJECTED`/`RETURNED`/`CANCELLED`→`draft`. `handlers.PayrollRunApprovalHandler.on_approved/on_rejected` call it (covers approve/reject), **and** queries that load a `pending_approval` run reconcile lazily — so a `RETURN`/`CANCEL` (which fire no handler callback) never strand the run.
- `mark_paid(run, actor)` → **approved-only**, needs `payroll.run.pay`; assign each payslip its **gapless `payslip` number** (idempotency `key=f"{run.id}:{employee_id}"` so a re-call never double-burns), set payslips `PayslipStatus.PAID`, set run `paid` + `paid_at = timezone.now()`, emit `payroll.run.completed`, `audit.record`. Immutability is enforced in the command layer (recompute is draft-only; paid payslips are never re-deleted) — **no DB trigger** (non-goal, no repo precedent).
- Export builders (pure, in `exports.py`): `bank_file_csv(run)` (**`bank_transfer` members only** — employee no/name, approved primary account via `EmployeePayDetails`, flagged primary else oldest approved, net), `cash_sheet_csv(run)` (**`cash`/`cheque` members** — employee no/name, net, a signature column), `journal_summary_csv(run)` (totals by component kind, **all members**). Served by gated endpoints, **reachable only for `approved`/`paid` runs** (payout instructions, never for a draft). A `bank_transfer` member with no account can't reach here because `submit_run` blocks it; cash members land on the cash sheet.

### 7.3 Permissions & roles

Permissions (`payroll.*`): `component.read|manage`, `structure.read|manage`, `paygroup.read|manage`, `salary.read|manage`, `run.read|manage|approve|pay`, `payslip.read|read_own`.

Roles (manifest): **`payroll_admin`** = all read/manage + `run.manage|read|pay` + `payslip.read` (maker; **not** `approve`). **`payroll_approver`** = `run.read|approve` + `payslip.read` (checker). `payroll.payslip.read_own` granted to the HR **`hr_employee`** ESS role via a payroll **data migration** (cross-module). `core.workflow.manage` is **not** given to payroll roles (workflow config stays an hr_admin/workflow-admin concern; the default definition is seeded).

**How maker/checker is actually enforced:** the real approve action is the core `POST /tasks/{id}/act` endpoint, gated by assignee identity, not by `payroll.run.approve`. So true SoD comes from the **workflow engine** (submitter auto-excluded) plus tasks routing to the `payroll_approver` role; `payroll.run.approve` gates the **Approvals inbox list / `mark_paid` is separate** and the UI hides Approve on one's own run. The seeded step's **`fallback_role = hr_admin`** (a senior role every payroll tenant has, since payroll requires hr) — deliberately **not** `payroll_admin`, so a second admin can never become the approver and defeat maker≠checker.

Menu (manifest, each gated by a payroll-owned perm): Pay runs, Approvals, Payslips, My payslips, and setup entries (Pay components, Salary structures, Pay groups, Employee salaries).

### 7.4 Events (manifest `events.publishes`)

`payroll.run.completed` (minimal payload, §4). (No `submitted`/`approved` events this slice — not needed; add later if a subscriber appears.)

### 7.5 Seed & demo

- `seed.py seed_defaults()`: register the `payroll.run` `WorkflowDefinition` — one step, `ApproverType.role` = `payroll_approver`, `fallback_role` = `hr_admin` (not `payroll_admin`, per §7.3), `require_context=[]`, SoD implicit. Seed-when-empty. Wired into the enable-hook + a seed data migration.
- `management/commands/seed_payroll_demo.py`: builds a realistic tenant (idempotent, seed-when-empty): components (basic, house_rent %, transport, overtime formula, a flat `loan` deduction — **no tax**), two structures (staff, management), one monthly pay group, ~6–8 employees across grades with salaries assigned to the group (including **one cash-paid joiner with no bank account**, to demo the cash path + payment-method override), one historical **Paid** run + one **Draft** run, and demo users: a `payroll_admin`, two `payroll_approver`s (to show SoD — the submitter-admin can't approve; an approver can), and a couple of employees with ESS. Reuses `users.create_user` + `UserRole`. Prints the created logins.

### 7.6 Frontend screens (`routes/payroll/`)

- **Components.tsx** — DataGrid + SidePanel form with the formula editor (text + live validate + variable palette).
- **Structures.tsx** + **StructureEditor.tsx** — list (DataGrid) + full-page editor (ordered component rows, per-structure overrides), modeled on `WorkflowEditor`.
- **PayGroups.tsx**, **Salaries.tsx** — DataGrid + SidePanel.
- **PayRuns.tsx** — DataGrid (+ "New run" in `actions`), status chips.
- **PayRunDetail.tsx** — full-page: header + `Stepper` for lifecycle, member payslip DataGrid with totals and a **payment-method column editable in draft** (flagging any `bank_transfer` member missing an account that would block submit), action buttons (Compute/Submit/Approve-hidden-for-own/Mark paid), export download buttons (bank file + cash sheet + journal).
- **Payslip.tsx** — document view (`Card`/`DetailList`), reused by admin and employee.
- **Payslips.tsx** (all) + **MyPayslips.tsx** (read-own).
- **Approvals.tsx** — inbox modeled on `LeaveInbox` + `taskIdByEntity` plumbing.
- `payrollAdmin.ts` hook wrappers; `routes.tsx` + `menuToNav.ts` decoration (PAYROLL group).

## 8. Left to the builder

Exact DTO field lists and column sets; debounce interval for live formula validation; CSV column order/formatting (follow a common bank-file layout, documented in `exports.py`); the precise `Stepper` step labels; test fixture values. Everything in §5 is binding; everything in §7 is the decided shape.

## 9. Builder-check resolutions (binding)

A fresh builder-check (verified against slice-1 code + the workflow/numbering/iam services) raised 10 issues; resolutions folded above. The three with product impact (confirm these):

- **Non-approve outcomes → Draft, reconciled from the request.** `RETURN`/`CANCEL` fire no handler callback in the engine, so relying only on `on_approved`/`on_rejected` would strand a run in `pending_approval`. Resolved by `sync_run_from_request` (§7.2): reject/return/cancel all return the run to Draft (re-editable); approve → Approved. No distinct "cancelled" terminal run state in v1.
- **Payment method per employee (bank/cash/cheque); submit blocks only on a real error.** Salaries are mostly cashless, but a new joiner with no account can be paid in cash. `PaymentMethod` is stored on `EmployeeSalary` and snapshotted onto each payslip (draft-overridable). Submit is blocked only if a member is uncomputed/failed, or is marked `bank_transfer` with no approved account — cash/cheque members pass freely. Exports split: bank file (bank-transfer), cash payout sheet (cash/cheque), journal summary (all); reachable only for approved/paid runs.
- **Maker/checker fallback = `hr_admin`, not `payroll_admin`** (§7.3), so a second admin can't become the approver. True SoD is the workflow engine's submitter-exclusion; `payroll.run.approve` gates inbox visibility/routing.

Calls I made (minor, no product impact): reuse slice-1 `Payslip.run_id` as the `pay_run` FK; add `PayslipStatus.PAID`; gapless payslip number assigned at `mark_paid` with idempotency key `run:employee` (never during draft compute — avoids burning/orphaning legal numbers on recompute); `compute_run` is per-employee savepoint (collect failures, not all-or-nothing); immutability via command-layer status gating, no DB trigger; formula-validate endpoint DTO = `{code, method, config}` → 200/422 (maps to `commands.validate_component`); `approval_request_id` back-pointer on PayRun is safe given the draft-only submit guard.
