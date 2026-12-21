# Payroll Slice 2 — Run Lifecycle + Setup Admin + Screens — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the headless payroll engine operable in-app — setup admin, a pay-run lifecycle (draft → approval → paid) on the workflow engine, payslip views, exports, roles, and a demo-seed command.

**Architecture:** New API/CQRS/UI on top of the merged `payroll` engine. Backend: ninja `router` auto-mounted at `/payroll`, `commands.py`/`queries.py` split, `PayrollError(DomainError)`, DTOs in `types.py`. Approval via `core.workflow` (`payroll.run` request type, handler + seeded definition). Exports generated on demand. Frontend: screens under `apps/shell/src/routes/payroll/`, orval hooks, server-driven nav from the manifest.

**Tech Stack:** Django 6.1 + django-ninja + django-tenants, real PostgreSQL; Bun+Vite+React18+TS+Tailwind v4, `@easybiz/ui`, `@easybiz/api-client` (orval + TanStack Query), vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-payroll-slice2-run-lifecycle-design.md` (read it — §5 constraints and §7 design are binding; §9 lists the builder-check resolutions).

## Global Constraints

- Money = `Decimal` `NUMERIC(19,4)`, `ROUND_HALF_UP`, pay-group currency step; never float. Keep salary out of events/logs/errors.
- CQRS: reads in `queries.py`, writes in `commands.py`. API endpoints gated by `auth=perm("payroll.…")`; `request.auth.id` is the actor. DTOs: `…Fields`/`…In`/`Create…Params`/`…Out` with `…Out.of(model)`.
- `PayrollError(DomainError)` with explicit HTTP status; no try/except in handlers (central `@api.exception_handler(DomainError)`).
- Manifest declares `permissions`, `roles`, `events.publishes`, `menu` (module-owned perms only). `core.*` grants and granting a payroll perm to HR's `hr_employee` role go in a **data migration** (`apps.get_model("iam", …)`).
- Seed: `seed.py seed_defaults()` idempotent + seed-when-empty, run by the enable-hook AND a data migration. Demo data = a management command, never an enable-hook.
- `handlers.py`/`providers.py` auto-imported by the registry (no `apps.ready()`).
- Numbering: PayRun = fast (`payroll_run`); payslip = gapless (`payslip`), assigned only at `mark_paid` with idempotency `key=f"{run.id}:{employee_id}"`.
- House style: no module docstrings; terse one-line docstrings; minimal inline comments; imports at module top (incl. migration `RunPython`); no underscore-prefix on new helper functions; enums not string literals; DRY seed (single source).
- Frontend: DataGrid primary action in the `actions` slot; add/edit = SidePanel; structure editor + run detail = full-page; payslip doc from `Card`/`DetailList`. Regen client via `refresh-schema.sh` + `generate`; wrap hooks in `payrollAdmin.ts`.
- Process: branch `payroll-run-lifecycle` (already created, off main). Backend tests on real PostgreSQL (NO sqlite/mocks). Security review before PR. No co-author/emoji on commits/PRs. User merges.

## Review Focus

Input classes the design implies that tasks must each pin with a test (most likely to bite first):

- **Resubmit after reject→draft** opens a *fresh* `ApprovalRequest`; the previous run's task does not linger or allow a stale approve. → Task 7.
- **Return / Cancel in the shared inbox** (no handler callback) still surfaces the run as Draft via lazy `sync_run_from_request`. → Tasks 7 & 8.
- **Cash joiner with no bank account** passes `submit_run`; a `bank_transfer` member with no approved account blocks it. → Task 7.
- **`mark_paid` called twice** does not double-burn gapless payslip numbers or re-emit/re-lock (idempotent key). → Task 7.
- **`compute_run` where one member has no effective salary** continues the batch, flags that member uncomputed, and blocks submit. → Task 7.
- **Paid-run immutability:** recompute is refused once a run leaves draft; a paid payslip is never deleted. → Task 7.
- **`read_own`** returns only the caller's payslips, never another employee's. → Tasks 8 & 10.

---

## Task 1: Models, enums, migration 0002

**Files:**
- Modify: `easybiz/modules/payroll/enums.py` (add `PayRunStatus`, `PaymentMethod`; add `PAID` to `PayslipStatus`)
- Modify: `easybiz/modules/payroll/models.py` (add `PayRun`; `EmployeeSalary.pay_group` + `.payment_method`; `Payslip` convert `run_id`→`pay_run` FK, add `number`, snapshot `payment_method`)
- Create: `easybiz/modules/payroll/migrations/0002_run_lifecycle.py`
- Test: `tests/test_payroll_runmodel.py`

**Interfaces:**
- Produces: `PayRun(id, number, pay_group→PayGroup, period_start, period_end, status, created_by, approval_request_id, gross, total_deductions, net, employee_count, paid_at, created_at)`, unique `(pay_group, period_start)`; `PayRunStatus{DRAFT,PENDING_APPROVAL,APPROVED,PAID,REJECTED}`; `PaymentMethod{BANK_TRANSFER,CASH,CHEQUE}`; `Payslip.pay_run` (FK, null), `Payslip.number` (char, null), `Payslip.payment_method`, `PayslipStatus.PAID`; `EmployeeSalary.pay_group` (FK, null), `.payment_method`.

- [ ] **Step 1: Write the failing test** `tests/test_payroll_runmodel.py` — create a `PayRun` (defaults to `DRAFT`), assert unique `(pay_group, period_start)` raises on duplicate; create a `Payslip` with `pay_run` + `payment_method`; assert `EmployeeSalary.pay_group`/`.payment_method` persist; assert `PayslipStatus.PAID` and the new enums expose the expected values.
- [ ] **Step 2: Run it, verify it fails** (`uv run pytest tests/test_payroll_runmodel.py -p no:xdist -q`).
- [ ] **Step 3: Add the enums**, then the `PayRun` model + the `EmployeeSalary`/`Payslip` fields. Money fields reuse `MONEY = dict(max_digits=19, decimal_places=4)`. Convert the stray `run_id` UUID to a real `pay_run = ForeignKey(PayRun, null=True, on_delete=PROTECT)`.
- [ ] **Step 4: Generate the migration** `uv run python manage.py makemigrations payroll` and rename to `0002_run_lifecycle.py`; verify it drops `run_id` and adds the FK + fields.
- [ ] **Step 5: Run the test + `makemigrations --check`** to confirm model/migration sync.
- [ ] **Step 6: Commit** (`feat(payroll): run-lifecycle models + enums (migration 0002)`).

## Task 2: Manifest — permissions, roles, events, menu

**Files:**
- Modify: `easybiz/modules/payroll/manifest.json`
- Create: `easybiz/modules/payroll/apps.py` (bare `AppConfig`, label `payroll`) if not present
- Test: `tests/test_payroll_manifest.py`

**Interfaces:**
- Produces permissions: `payroll.{component,structure,paygroup,salary}.{read,manage}`, `payroll.run.{read,manage,approve,pay}`, `payroll.payslip.{read,read_own}`. Roles: `payroll_admin` (all read/manage + `run.manage,read,pay` + `payslip.read`), `payroll_approver` (`run.read,approve` + `payslip.read`). Events `publishes: ["payroll.run.completed"]`. Menu entries (route → permission) per design §7.3.

- [ ] **Step 1: Write the failing test** — provision a tenant with `("hr","payroll")`; assert every declared `payroll.*` permission exists in the `Permission` table; assert `payroll_admin`/`payroll_approver` roles exist with the expected `RolePermission` rows; assert `iam.menu_for` returns the payroll menu entries for a holder of the gating perms.
- [ ] **Step 2: Run it, verify it fails.**
- [ ] **Step 3: Author `manifest.json`** `permissions`/`roles`/`events`/`menu` blocks (model on `timesheets/manifest.json`; keep `requires: hr`, `consumes: EmployeeProvider`). Add `apps.py` if missing.
- [ ] **Step 4: Run the test** (the provision fixture syncs perms + seeds roles on enable).
- [ ] **Step 5: Commit** (`feat(payroll): manifest permissions, roles, events, menu`).

## Task 3: Cross-module grant — employee read-own

**Files:**
- Create: `easybiz/modules/payroll/migrations/0003_payslip_read_own_grant.py`
- Test: `tests/test_payroll_manifest.py` (extend)

**Interfaces:** Consumes Task 2 roles. Grants `payroll.payslip.read_own` to the HR `hr_employee` role via `Role`/`RolePermission` `get_or_create` (depends on `("iam","0001_initial")` and HR's role migration; mirror `hr/migrations/0025`). Imports at module top.

- [ ] **Step 1: Write the failing test** — after provisioning `("hr","payroll")`, assert `hr_employee` role holds `payroll.payslip.read_own`.
- [ ] **Step 2: Run it, verify it fails.**
- [ ] **Step 3: Write the data migration** (idempotent `get_or_create`, `RunPython.noop` reverse).
- [ ] **Step 4: Run the test.**
- [ ] **Step 5: Commit** (`feat(payroll): grant payslip.read_own to hr_employee`).

## Task 4: Seed — payroll.run workflow definition

**Files:**
- Create: `easybiz/modules/payroll/seed.py`
- Create: `easybiz/modules/payroll/migrations/0004_seed_run_workflow.py`
- Test: `tests/test_payroll_seed.py`

**Interfaces:**
- Produces: `seed_defaults()` (called by `lifecycle._seed_module_defaults` on enable) → registers a `payroll.run` `WorkflowDefinition` via `workflow.commands.register_default_definitions([...])`: one `WorkflowStep`, `ApproverType.ROLE` ref `payroll_approver`, `fallback_role="hr_admin"`, `rule=any_of`, `min_approvals=1`, `require_context=[]`. Seed-when-empty (the register helper skips if a definition exists for the request_type).

- [ ] **Step 1: Write the failing test** — provision `("hr","payroll")`; assert exactly one active `WorkflowDefinition` for `payroll.run` with one step whose approver role is `payroll_approver` and `fallback_role=hr_admin`; call `seed_defaults()` again and assert still one (idempotent).
- [ ] **Step 2: Run it, verify it fails.**
- [ ] **Step 3: Write `seed.py`** with a `_PAYROLL_WORKFLOW` constant (single source) + `seed_defaults()`; write the data migration that imports and calls `seed_defaults()` (depends on the latest `workflow` migration), model on `timesheets/migrations/0004`.
- [ ] **Step 4: Run the test.**
- [ ] **Step 5: Commit** (`feat(payroll): seed payroll.run approval workflow`).

## Task 5: Approval handler + run↔request reconciliation

**Files:**
- Create: `easybiz/modules/payroll/handlers.py`
- Test: `tests/test_payroll_runmodel.py` (extend) — handler unit behavior with a stub request

**Interfaces:**
- Produces: `sync_run_from_request(run: PayRun) -> PayRun` — reads the linked `ApprovalRequest.status` and sets `run.status`: `APPROVED→approved`, `REJECTED|RETURNED|CANCELLED→draft`; saves. `class PayrollRunApprovalHandler` with `on_approved(request)`/`on_rejected(request)` that look up the run by `request.entity_id` and call `sync_run_from_request`. Module-level `register_handler("payroll.run", PayrollRunApprovalHandler(), context_keys=["pay_group_code","period_start","period_end","employee_count"])`.
- Consumes: Task 1 `PayRun`.

- [ ] **Step 1: Write the failing test** — create a `PayRun` linked to an `ApprovalRequest`; drive the request to each status and assert `sync_run_from_request` maps it correctly (approved→approved; rejected/returned/cancelled→draft).
- [ ] **Step 2: Run it, verify it fails.**
- [ ] **Step 3: Implement `handlers.py`** + registration. Guard a missing run (log + return).
- [ ] **Step 4: Run the test.**
- [ ] **Step 5: Commit** (`feat(payroll): run approval handler + request reconciliation`).

## Task 6: Setup CRUD commands + queries

**Files:**
- Modify: `easybiz/modules/payroll/commands.py` (add setup writes)
- Create: `easybiz/modules/payroll/queries.py`
- Test: `tests/test_payroll_setup_commands.py`

**Interfaces:**
- Produces commands (each takes a `*Params` with `actor_id`, audits, returns the model): `create_component`/`update_component` (call existing `validate_component`; unique `(code, effective_from)` → 409), `create_structure`/`update_structure` (+ `set_structure_components(structure, [(code, order, override)])`), `create_pay_group`/`update_pay_group`, `create_salary`/`update_salary` (sets `pay_group`, `payment_method`). Queries (public reads returning models/DTO inputs): `all_components`, `all_structures`, `structure_components(structure)`, `all_pay_groups`, `employee_salaries`, plus internal lookups for the command layer.
- Consumes: `commands.validate_component` (exists), Task 1 models.

- [ ] **Step 1: Write failing tests** — create/update each setup entity; `create_component` with an invalid formula raises `FormulaError`; duplicate `(code, effective_from)` raises `PayrollError(…, 409)`; `set_structure_components` orders rows; `create_salary` stores `pay_group` + `payment_method`.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement** the commands + queries (sectioned `# public reads` / `# internal lookups`). Reuse `MONEY`, enums, `audit.record`.
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll): setup CRUD commands + queries`).

## Task 7: Run lifecycle commands

**Files:**
- Modify: `easybiz/modules/payroll/commands.py` (run lifecycle writes)
- Modify: `easybiz/modules/payroll/queries.py` (run reads, member resolution)
- Test: `tests/test_payroll_run_lifecycle.py`

**Interfaces:**
- Produces: `create_run(CreateRunParams)`; `run_members(run) -> list[UUID]` (effective-salary `pay_group==run.pay_group` at `as_of=max(period_start,hire)`); `compute_run(run, actor)` (draft-only; per-employee savepoint; snapshot `payment_method` onto payslip; record failed members; re-aggregate `gross/total_deductions/net/employee_count`); `submit_run(run, actor)` (draft-only; block if any member uncomputed/failed OR `bank_transfer` with no approved account; `workflow.submit("payroll.run", …, context=no-amounts)`; store `approval_request_id`; status `pending_approval`); `mark_paid(run, actor)` (approved-only; assign gapless payslip `number` with idempotency key `f"{run.id}:{employee_id}"`; set payslips `PAID`; status `paid` + `paid_at`; `events.publish("payroll.run.completed", {run_id,pay_group_id,period_start,period_end,employee_count,status}, producer="payroll")`; `audit.record`; idempotent on re-call).
- Consumes: `engine.compute_payslip`, Task 5 `sync_run_from_request`, `numbering`, `EmployeePayDetails` via `capabilities.get`.

- [ ] **Step 1: Write failing tests** (each a named case):
  - `test_full_lifecycle_draft_to_paid` — create→compute→submit→approver `act(approve)`→`mark_paid`; payslips get numbers + `PAID`; one `payroll.run.completed` emitted with no amounts.
  - `test_sod_submitter_cannot_approve` — submitter has no task; a second `payroll_approver` can approve.
  - `test_reject_returns_to_draft_then_resubmit_opens_fresh_request` — reject→draft; resubmit creates a new `ApprovalRequest`; the old task can't approve.
  - `test_return_reconciles_to_draft_via_sync` — approver `act(return)`; loading the run reconciles to draft (no handler callback path).
  - `test_cash_joiner_passes_submit_but_bank_transfer_without_account_blocks` — cash member with no account submits fine; a `bank_transfer` member with no approved account raises `PayrollError`.
  - `test_compute_run_skips_failing_member_and_blocks_submit` — a member with no effective salary is flagged uncomputed; `submit_run` raises until resolved.
  - `test_mark_paid_is_idempotent` — second `mark_paid` does not change payslip numbers or re-emit.
  - `test_recompute_refused_once_not_draft` — `compute_run` on a non-draft run raises; paid payslips are never deleted.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement** the commands + `run_members`. Per-employee `transaction.atomic()` savepoint around each `compute_payslip`. Use `numbering` gapless with the idempotency key. Keep amounts out of the event/audit payloads.
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll): run lifecycle (create/compute/submit/mark-paid)`).

## Task 8: Run & payslip queries (incl. read-own + lazy reconcile)

**Files:**
- Modify: `easybiz/modules/payroll/queries.py`
- Test: `tests/test_payroll_queries.py`

**Interfaces:**
- Produces: `all_runs()`, `run_detail(run_id)` (lazily `sync_run_from_request` if `pending_approval`), `run_payslips(run)`, `all_payslips(filters)`, `own_payslips(employee_id)`, `payslip_detail(payslip_id)`. Returns models/DTO inputs for the API layer.
- Consumes: Task 5 `sync_run_from_request`, Task 1 models.

- [ ] **Step 1: Write failing tests** — `own_payslips(emp)` returns only that employee's payslips (not others'); `run_detail` on a `pending_approval` run whose request was returned reflects `draft`.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement** the queries.
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll): run + payslip queries with read-own and reconcile`).

## Task 9: Exports (bank file, cash sheet, journal)

**Files:**
- Create: `easybiz/modules/payroll/exports.py`
- Test: `tests/test_payroll_exports.py`

**Interfaces:**
- Produces (pure functions returning CSV text): `bank_file_csv(run)` (`bank_transfer` members; account from `EmployeePayDetails`, flagged-primary else oldest approved; net), `cash_sheet_csv(run)` (`cash`/`cheque` members; net; signature column), `journal_summary_csv(run)` (totals by component kind, all members). Document the column order at the top of the file.
- Consumes: Task 8 queries, `EmployeePayDetails`.

- [ ] **Step 1: Write failing tests** — a run with a bank member + a cash joiner: bank file contains only the bank member with their account; cash sheet contains only the joiner; journal totals equal run `gross`/`deductions`/`net`.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement** with `csv`/`io.StringIO`.
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll): bank-file, cash-sheet, journal exports`).

## Task 10: API + DTOs

**Files:**
- Create: `easybiz/modules/payroll/api.py`, `easybiz/modules/payroll/types.py`
- Test: `tests/test_payroll_api.py`

**Interfaces:**
- Produces: a module-level `router = Router()` auto-mounted at `/payroll`. Endpoints gated by `auth=perm("payroll.…")`: setup CRUD (`component`/`structure`/`paygroup`/`salary`), `POST /components/validate` (`{code,method,config}`→200/422), run endpoints (`list`/`create`/`{id}` detail/`compute`/`submit`/`mark-paid`), payslips (`list` gated `payslip.read`, `GET /payslips/mine` gated `payslip.read_own`, `{id}` detail), exports (`GET /runs/{id}/bank-file|cash-sheet|journal` → CSV, gated `run.pay`, approved/paid only, `audit.record` on access). DTOs in `types.py` (`…Fields`/`…In`/`Create…Params`/`…Out.of`).
- Consumes: Tasks 6–9.

- [ ] **Step 1: Write failing tests** (ninja `TestClient` under a provisioned tenant + tokened users) — an unpermitted user gets 403; `payroll_admin` can create setup + a run + compute + submit; a `payroll_approver` (not submitter) approves; `mark-paid` then exports download; `GET /payslips/mine` as an employee returns only own; `components/validate` returns 422 on a bad formula.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement** `types.py` then `api.py` (model on `timesheets/api.py`; `Status(201,…)`/`Status(204,None)`; CSV via ninja `HttpResponse`).
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll): API endpoints + DTOs`).

## Task 11: Demo-seed management command

**Files:**
- Create: `easybiz/modules/payroll/management/commands/seed_payroll_demo.py` (+ `__init__.py` files)
- Test: `tests/test_payroll_demo_seed.py`

**Interfaces:**
- Produces: `seed_payroll_demo` command — idempotent, seed-when-empty; builds components (basic, house_rent %, transport, overtime formula, a flat `loan` deduction — no tax), two structures, one monthly pay group, ~6–8 employees (incl. one cash-paid joiner with no bank account), salaries assigned to the group, one historical **Paid** run + one **Draft** run, and demo users: a `payroll_admin`, two `payroll_approver`s, a couple of employees (ESS). Reuses `users.create_user` + `UserRole` and the Task 6/7 commands (single source — do not re-implement setup logic). Prints created logins.

- [ ] **Step 1: Write the failing test** — run the command in a provisioned tenant; assert the components/structures/pay group/employees/salaries exist, a Paid run + a Draft run exist, the demo users exist with their roles; run it again and assert no duplicates.
- [ ] **Step 2: Run it, verify it fails.**
- [ ] **Step 3: Implement** the command calling the command/seed layer.
- [ ] **Step 4: Run the test.**
- [ ] **Step 5: Commit** (`feat(payroll): demo-seed management command`).

## Task 12: Backend regression gate + schema snapshot

**Files:** none (verification); Modify: `frontend/packages/api-client/src/openapi.json` (regenerated snapshot)

- [ ] **Step 1:** Run the full backend payroll suite + a module-system regression (`uv run pytest tests/ -k "payroll or module_system or workflow or iam" -p no:xdist -q`); read the output.
- [ ] **Step 2:** Refresh the committed OpenAPI snapshot: `bun run --filter @easybiz/api-client refresh-schema`.
- [ ] **Step 3: Commit** (`chore(payroll): refresh openapi snapshot`).

## Task 13: Frontend client hooks

**Files:**
- Modify: generated client (via `bun run --filter @easybiz/api-client generate`)
- Create: `frontend/apps/shell/src/routes/payroll/payrollAdmin.ts`

**Interfaces:** Produces `payrollAdmin.ts` wrapping the generated `useEasybizModulesPayroll…` hooks (queries + mutations) behind intent-named functions (`usePayComponents`, `useCreateRun`, `useComputeRun`, `useSubmitRun`, `useMarkPaid`, `useMyPayslips`, …).

- [ ] **Step 1:** Regenerate the client; verify `useEasybizModulesPayroll…` hooks exist.
- [ ] **Step 2:** Write `payrollAdmin.ts` wrappers.
- [ ] **Step 3: Commit** (`feat(payroll-ui): api-client hooks + wrappers`).

## Task 14: Setup screens

**Files:**
- Create: `routes/payroll/{Components,Structures,StructureEditor,PayGroups,Salaries}.tsx` + `FormulaField.tsx` + `*.test.tsx`
- Test: colocated vitest tests

**Interfaces:** Consumes Task 13 hooks. `FormulaField` = `Field` + `Input` + debounced `components/validate` call + a variable-name palette. Components/PayGroups/Salaries = DataGrid + SidePanel (primary action in `actions`). Structures = DataGrid + full-page `StructureEditor` (ordered component rows, model on `WorkflowEditor`).

- [ ] **Step 1: Write failing tests** — a list renders rows + the "New …" action in the toolbar; a SidePanel form submits via `mutateAsync`; `FormulaField` shows a validation error on a bad formula.
- [ ] **Step 2: Run them, verify they fail** (`bun run --filter @easybiz/shell test`, serial).
- [ ] **Step 3: Implement** the screens (reuse Positions.tsx / WorkflowEditor.tsx patterns).
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll-ui): setup screens`).

## Task 15: Pay-run list + run detail

**Files:**
- Create: `routes/payroll/{PayRuns,PayRunDetail}.tsx` + `payRunForm.ts` + `*.test.ts(x)`

**Interfaces:** Consumes Task 13 hooks. `PayRuns` = DataGrid + "New run" (SidePanel: pay group + period). `PayRunDetail` = full-page: `Stepper` for lifecycle, member payslip DataGrid with totals + a draft-editable payment-method column (flags a `bank_transfer` member with no account), action buttons (Compute / Submit / Approve-hidden-on-own / Mark paid gated by `run.pay`), export download buttons (bank file, cash sheet, journal).

- [ ] **Step 1: Write failing tests** — `payRunForm` derive/format helpers (period labels, total formatting, which actions are enabled per status); run-detail renders the stepper + member grid and disables Submit while a member is uncomputed/blocked.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement** (reuse WorkflowEditor full-page pattern; downloads via the export endpoints).
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll-ui): pay-run list + detail`).

## Task 16: Payslip doc + payslip lists

**Files:**
- Create: `routes/payroll/{Payslip,Payslips,MyPayslips}.tsx` + `*.test.tsx`

**Interfaces:** `Payslip` = document view from `Card`/`SectionHeading`/`DetailList` (earnings, deductions, net, payment method, rule-version-aware line explanations), reused by admin + employee. `Payslips` = all (gated `payslip.read`); `MyPayslips` = `GET /payslips/mine`.

- [ ] **Step 1: Write failing tests** — the payslip doc renders earnings/deductions/net from a fixture; `MyPayslips` lists only the caller's slips.
- [ ] **Step 2: Run them, verify they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.**
- [ ] **Step 5: Commit** (`feat(payroll-ui): payslip document + lists`).

## Task 17: Approvals inbox + route/nav registration

**Files:**
- Create: `routes/payroll/Approvals.tsx` + `Approvals.test.tsx`
- Modify: `frontend/apps/shell/src/app/routes.tsx`, `frontend/apps/shell/src/app/menuToNav.ts` (+ `navIcons.tsx`)

**Interfaces:** `Approvals` = inbox modeled on `LeaveInbox` + `taskIdByEntity`, acting via the workflow-task hook (`approve`/`reject`/`return`), Approve hidden on own runs. Register all payroll routes (list/`:id`/`new` as needed) under `AppLayout`; add `ROUTE_META` entries + a PAYROLL group label/prefix set so the server-driven menu items bucket correctly.

- [ ] **Step 1: Write the failing test** — the inbox lists pending runs with a task and hides Approve on the viewer's own run.
- [ ] **Step 2: Run it, verify it fails.**
- [ ] **Step 3: Implement** the inbox + register routes/nav.
- [ ] **Step 4: Run the test + the full frontend suite** (serial / low worker count to avoid contention).
- [ ] **Step 5: Commit** (`feat(payroll-ui): approvals inbox + routes/nav`).

---

## Notes for execution

- Backend tasks (1–11) are mostly sequential by interface dependency; 12 is a gate; frontend (13–17) depends on 12's schema. Run backend tests **serially** (`-p no:xdist`) to avoid the shared-test-DB contention seen earlier; never run two pytest invocations at once.
- Before the PR: a **security review** of salary reads, the export endpoints (bank accounts + net), authz gating, and SoD; then a fresh whole-branch review on the most capable model.
