# HR-core Slice 4 — lifecycle + compliance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver onboarding/offboarding checklist templates + runs (spawned on hire/terminate), documents with expiry alerting, policy acknowledgements, HR cases (permissioned confidential notes), and a probation-ending list — the lifecycle + compliance spine of HR-core.

**Architecture:** Extends the `hr` module (`easybiz/modules/hr`) from Slices 1–3, mirroring its `models/enums/types/queries/commands/api/handlers` conventions. Checklist runs are spawned by `@subscribe` handlers on the existing `hr.employee.hired` / `hr.employee.terminated` events (idempotent via the inbox dispatcher). Documents hold metadata + expiry only (`file_ref` null until F10 lands — the soft-dep fallback).

**Tech Stack:** Django 6.1 + django-tenants + django-ninja + Postgres; tests on real Postgres via `provision(modules=(...))` / `synced`.

**Spec:** `docs/superpowers/specs/2026-12-10-easybiz-hr-core-design.md` (§D Lifecycle — onboarding/offboarding checklists, probation; §H Compliance & cases — documents+expiry, policy acks, HR cases; §J permissions `hr.document.read|manage`, `hr.case.read|manage`; "Domain rules"; the F10/F8 soft-dep fallback table).

## Global Constraints

- Builds on Slices 1–3 (migrations `0001`–`0011`; `hr.employee.hired`/`terminated` events already published; `probation_end` already a column on `Employee`). New migrations continue the chain (`0012`+), one per task, additive.
- House style: **no module docstrings; terse one-line docstrings; minimal comments; imports at top.** Tests on **real PostgreSQL**.
- Follow existing HR conventions exactly: `commands.py` raises `HrError(DomainError)` with a status; `queries.py` holds reads; DTOs are `ninja.Schema` with `of(...)`; routes gate via `auth=perm("...")` / `authenticated`; `request.auth.id` is actor; audit via `easybiz.core.audit.service.record`; in-handler permission checks via `iam.has_permission(iam_cache.cached_permissions_for(request.auth.id), code)` (the `_has(request, code)` helper already exists in `api.py`); `@subscribe("event")` handlers in `handlers.py` receive `event` with `event["payload"]`.
- Enums are `StrEnum` with `choices()`. Nested sub-resources are IDOR-scoped by BOTH ids (the Slice-1 rule): a document/checklist-item addressed via the wrong parent id → 404.
- No `hr_` foreign key to another module's table.
- New permissions (manifest): `hr.checklist.manage`, `hr.document.read`, `hr.document.manage`, `hr.case.read`, `hr.case.manage`. Policies are managed under the existing `hr.settings.manage`; policy acknowledgement is by the authenticated employee (own record). `hr_admin` gains all five new permissions; `hr_manager` gains `hr.document.read`; `hr_employee` gains nothing new (ESS reads its own documents/policies via `/me`-style own-scoping, deferred to Slice 5 — Slice 4 gates document/case reads on the new permissions).
- **Case confidential notes are gated by `hr.case.read`** — a caller without it never receives the `notes` field. Documents hidden without `hr.document.read`. **Security-review the new permissions, the case-notes gating, and the document/checklist IDOR scoping before the PR** (standing rule).
- `gh auth switch --user ImranZahoor`; branch `hr-slice4` is **stacked on `hr-slice3`** (rebase onto main after #109/#110/#111 merge: `git rebase --onto main hr-slice3 hr-slice4`); commit/push only when asked; NO co-author/attribution/emoji lines.

## Review Focus

- **Checklist spawn is idempotent** — a replayed `hr.employee.hired` does not create duplicate onboarding runs for the same employee; only `is_active` templates of the matching trigger spawn; an employee hired while no template exists simply gets no run (no crash). (Task 2)
- **Offboarding on terminate** — `hr.employee.terminated` spawns offboarding runs via the dispatcher, idempotent on replay, independent of onboarding. (Task 2)
- **Checklist-item completion is scoped + state-guarded** — completing an item via the wrong run id → 404; completing an already-done item is a no-op/409, never double-audited. (Task 2)
- **Document expiry window** — `GET /documents/expiring?within_days=N` returns documents whose `expiry_date` is within `[today, today+N]`, excludes null-expiry and already-expired-long-ago per the rule, and the default window applies when `within_days` is omitted. (Task 3)
- **Document IDOR** — a document addressed via another employee's id → 404; documents scope to their employee. (Task 3)
- **Policy ack uniqueness** — one acknowledgement per (employee, policy, version); re-acking the same version is idempotent (no duplicate row); acking a newer version records a new row. (Task 4)
- **Case notes confidentiality** — a caller with `hr.case.read` sees `notes`; a caller lacking it (even with other HR perms) never receives `notes`; case listing/read is `hr.case.read`-gated, writes `hr.case.manage`-gated. (Task 5)

---

## Task 1: Checklist templates

**Files:** modify `easybiz/modules/hr/{enums,models,types,queries,commands,api}.py`, `manifest.json`; add migration `0012_checklist_template`. Test: `tests/test_hr_checklist_templates_api.py`.

**Interfaces:**
- Produces: enum `ChecklistTrigger` (`onboarding | offboarding`); models `ChecklistTemplate`, `ChecklistTemplateItem`; `commands.create_checklist_template`, `update_checklist_template`, `add_template_item`, `remove_template_item`; `queries.list_checklist_templates(trigger=None, active_only=False)`, `queries.get_checklist_template(template_id)`, `queries.active_templates_for(trigger)`, `queries.list_template_items(template_id)`, `queries.get_template_item(template_id, item_id)`.

**Model `ChecklistTemplate`** (`hr_checklist_template`; id uuid, created_at): `name` CharField(150); `trigger` CharField(choices `ChecklistTrigger`); `is_active` BooleanField(default=True).
**Model `ChecklistTemplateItem`** (`hr_checklist_template_item`; id uuid): FK→`ChecklistTemplate` CASCADE (`related_name="items"`); `order` IntegerField(default=0); `label` CharField(200); `assignee_role` CharField(100, blank, default="") — a free-text role name (e.g. `"hr_admin"`, `"manager"`), not an FK.

- [ ] **Step 1: Write failing tests** — `POST /api/hr/checklist-templates` (`hr.checklist.manage`) with `{name, trigger}` → 201 + listed; `POST /api/hr/checklist-templates/{id}/items` adds an ordered item; `GET /api/hr/checklist-templates?trigger=onboarding` filters; `PATCH` renames + deactivates; `DELETE` an item (scoped by `(template_id, item_id)` → wrong template id = 404); a token without `hr.checklist.manage` → 403; items come back ordered by `order`.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `ChecklistTrigger` enum; the two models + `0012` migration; DTOs; commands/queries; routes `GET/POST /checklist-templates`, `PATCH /checklist-templates/{id}`, `GET/POST /checklist-templates/{id}/items`, `DELETE /checklist-templates/{id}/items/{item_id}` (all `hr.checklist.manage`). Add `hr.checklist.manage` to `manifest.json`; `hr_admin` gains it.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR checklist templates (hr slice 4)`).

## Task 2: Checklist runs + spawn on hire/terminate

**Files:** modify `easybiz/modules/hr/{enums,models,types,queries,commands,api,handlers}.py`; add migration `0013_checklist_run`. Test: `tests/test_hr_checklist_runs.py`.

**Interfaces:**
- Consumes: Task-1 templates; the existing `hr.employee.hired` / `hr.employee.terminated` events; `@subscribe` from `easybiz.core.kernel.registry`.
- Produces: enum `ChecklistItemStatus` (`pending | done`); models `ChecklistRun`, `ChecklistItem`; `commands.spawn_checklist_runs(employee_id, trigger, actor_id=None)` (creates one run per active template of that trigger, copying its items), `commands.complete_checklist_item(run_id, item_id, actor_id)`; `queries.list_checklist_runs(employee_id)`, `queries.get_checklist_run(run_id)`, `queries.get_run_item(run_id, item_id)`, `queries.run_exists(employee_id, template_id)` (for idempotent spawn).

**Model `ChecklistRun`** (`hr_checklist_run`; id uuid, created_at): FK→`Employee` CASCADE (`related_name="checklist_runs"`); FK→`ChecklistTemplate` PROTECT; `trigger` CharField(choices `ChecklistTrigger`); `status` CharField — derive `done` when all items done, else `open` (store `open|done`, recompute on item completion); `UniqueConstraint(fields=["employee","template"], name="hr_checklist_run_once")` (idempotent spawn).
**Model `ChecklistItem`** (`hr_checklist_item`; id uuid): FK→`ChecklistRun` CASCADE (`related_name="items"`); `order` IntegerField(default=0); `label` CharField(200); `assignee_role` CharField(100, blank, default=""); `status` CharField(choices `ChecklistItemStatus`, default `pending`); `completed_by` UUIDField(null); `completed_at` DateTimeField(null).

- [ ] **Step 1: Write failing tests** — with an active onboarding template (2 items) present, creating an employee (`POST /employees`) spawns one onboarding run with 2 `pending` items (assert via `GET /employees/{id}/checklists`); **replaying** `hr.employee.hired` (dispatch the same event twice) does NOT create a second run (the `run_exists`/unique guard); terminating the employee spawns the offboarding run (with an active offboarding template); `POST /api/hr/checklists/{run_id}/items/{item_id}/complete` (`hr.checklist.manage`) marks it `done` + sets `completed_by/at`, and when the last item completes the run flips to `done`; completing via a wrong `run_id` → 404; completing an already-`done` item → 409. An employee hired with NO active onboarding template → no run, no error.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `ChecklistItemStatus` enum; the two models + `0013` migration; `spawn_checklist_runs` (guarded by `run_exists` per template, copies template items in order, all in one `transaction.atomic()`); `complete_checklist_item` (404 scope, 409 if already done, recompute run status); routes `GET /employees/{id}/checklists`, `POST /checklists/{run_id}/items/{item_id}/complete`. Handlers: `@subscribe("hr.employee.hired")` → `spawn_checklist_runs(payload["employee_id"], ChecklistTrigger.ONBOARDING)`; `@subscribe("hr.employee.terminated")` → `spawn_checklist_runs(payload["employee_id"], ChecklistTrigger.OFFBOARDING)`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR checklist runs spawned on hire/terminate (hr slice 4)`).

## Task 3: Documents + expiry

**Files:** modify `easybiz/modules/hr/{models,types,queries,commands,api}.py`, `manifest.json`; add migration `0014_document`. Test: `tests/test_hr_documents_api.py`.

**Interfaces:**
- Produces: model `Document`; `commands.add_document(employee_id, params, actor_id)`, `update_document(employee_id, document_id, changes, actor_id)`, `remove_document(employee_id, document_id, actor_id)`; `queries.list_documents(employee_id)`, `queries.get_document(employee_id, document_id)` (BOTH ids), `queries.expiring_documents(within_days, today)`.

**Model `Document`** (`hr_document`; id uuid, created_at): FK→`Employee` CASCADE (`related_name="documents"`); `kind` CharField(60) — free-text (visa, right_to_work, certification, …) for domain-versatility; `name` CharField(200); `issued_date` DateField(null); `expiry_date` DateField(null); `file_ref` CharField(300, blank, default="") — empty until F10. New perms `hr.document.read`, `hr.document.manage`; `hr_admin` gains both, `hr_manager` gains `hr.document.read`.

- [ ] **Step 1: Write failing tests** — `POST /api/hr/employees/{id}/documents` (`hr.document.manage`) → 201 + listed; `GET` list requires `hr.document.read` (a token with `hr.employee.read` but not `hr.document.read` → 403); `PATCH`/`DELETE` scoped to the employee (wrong employee id → 404); `GET /api/hr/documents/expiring?within_days=30` returns a doc expiring in 10 days, excludes one expiring in 90 days, excludes a null-expiry doc, excludes one that expired 10 days ago; omitting `within_days` uses the default (30).
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `Document` model + `0014` migration; DTOs; commands/queries (`expiring_documents` = `expiry_date__isnull=False, expiry_date__gte=today, expiry_date__lte=today+within_days`); routes `GET/POST /employees/{id}/documents` (read/manage), `PATCH/DELETE /employees/{id}/documents/{document_id}` (manage), `GET /documents/expiring` (`hr.document.read`, `within_days: int = 30`). Add the two permissions + role grants to `manifest.json`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR documents + expiry report (hr slice 4)`).

> **Note:** the HR-settings-driven default expiry window (design §J) is approximated here by the `within_days` query default of 30; wiring it to a stored HR setting is a thin follow-up, out of scope for this slice.

## Task 4: Policies + acknowledgements

**Files:** modify `easybiz/modules/hr/{models,types,queries,commands,api}.py`; add migration `0015_policy`. Test: `tests/test_hr_policies_api.py`.

**Interfaces:**
- Produces: models `Policy`, `PolicyAck`; `commands.create_policy`, `update_policy`, `acknowledge_policy(policy_id, employee_id, actor_id)`; `queries.list_policies(active_only=False)`, `queries.get_policy(policy_id)`, `queries.policy_code_exists(code)`, `queries.list_acks(policy_id=None, employee_id=None)`, `queries.ack_exists(policy_id, employee_id, version)`.

**Model `Policy`** (`hr_policy`; id uuid, created_at): `code` CharField(40, unique); `name` CharField(200); `version` CharField(20, default="1"); `body` TextField(blank, default=""); `is_active` BooleanField(default=True).
**Model `PolicyAck`** (`hr_policy_ack`; id uuid, created_at): FK→`Policy` PROTECT (`related_name="acks"`); FK→`Employee` CASCADE; `version` CharField(20) — the policy version acknowledged; `UniqueConstraint(fields=["policy","employee","version"], name="hr_policy_ack_once")`.

- [ ] **Step 1: Write failing tests** — `POST /api/hr/policies` (`hr.settings.manage`) → 201 + listed; duplicate `code` → 409; `GET /api/hr/policies` (any authenticated member) lists active policies; `POST /api/hr/policies/{id}/ack` by a member whose `user_id` links an employee records an ack for the policy's current version; **re-acking the same version** → idempotent (no second row, 200); after bumping the policy version (`PATCH` version) a new ack is a new row; acking by a caller who is not an employee → 404 (`"not an employee"`); a non-`hr.settings.manage` token on `POST /policies` → 403.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `Policy` + `PolicyAck` models + `0015` migration; DTOs; commands/queries (`acknowledge_policy` resolves the caller's employee, records an ack for the policy's current `version` via `get_or_create` on `(policy, employee, version)` — idempotent); routes `GET/POST /policies` (`GET` `authenticated`, `POST` `hr.settings.manage`), `PATCH /policies/{id}` (`hr.settings.manage`), `POST /policies/{id}/ack` (`authenticated`, own employee via `employee_for_user`), `GET /policies/{id}/acks` (`hr.employee.read`).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR policies + acknowledgements (hr slice 4)`).

## Task 5: HR cases + probation-ending list

**Files:** modify `easybiz/modules/hr/{enums,models,types,queries,commands,api}.py`, `manifest.json`; add migration `0016_case`. Test: `tests/test_hr_cases_api.py`, `tests/test_hr_probation.py`.

**Interfaces:**
- Produces: enums `CaseKind` (`grievance | disciplinary | other`), `CaseStatus` (`open | closed`); model `Case`; `commands.open_case`, `update_case`, `close_case`; `queries.list_cases(employee_id=None, status=None)`, `queries.get_case(case_id)`, `queries.probation_ending(within_days, today)`.

**Model `Case`** (`hr_case`; id uuid, created_at): FK→`Employee` CASCADE (`related_name="cases"`); `kind` CharField(choices `CaseKind`); `subject` CharField(200); `notes` TextField(blank, default="") — **confidential**, only serialized when the caller holds `hr.case.read`; `status` CharField(choices `CaseStatus`, default `open`); `opened_by` UUIDField(null); `opened_at` DateTimeField(auto_now_add via created_at is fine); `closed_at` DateTimeField(null). New perms `hr.case.read`, `hr.case.manage`; `hr_admin` gains both.

**Notes gating:** `CaseOut.of(case, include_notes: bool)` — when `include_notes` is False, set `notes=""` (or omit) in the DTO. The route passes `include_notes=_has(request, "hr.case.read")`. Since list/read is already `hr.case.read`-gated, the gating mainly protects a future lower-tier reader; implement it so `notes` is never emitted without `hr.case.read`.

- [ ] **Step 1: Write failing tests** — `POST /api/hr/cases` (`hr.case.manage`) with `{employee_id, kind, subject, notes}` → 201; `GET /api/hr/cases?employee_id=&status=` (`hr.case.read`) lists them WITH `notes`; a token with `hr.case.manage` but NOT `hr.case.read`... (see ruling) ; `PATCH` updates; `POST /api/hr/cases/{id}/close` sets `status=closed` + `closed_at`; a token lacking `hr.case.read` → 403 on the list/read; `GET /api/hr/probation-ending?within_days=30` (`hr.employee.read`) returns an employee whose `probation_end` is within 30 days, excludes one 90 days out and one with null `probation_end`.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `CaseKind`/`CaseStatus` enums; `Case` model + `0016` migration; DTOs with the notes-gating `of(case, include_notes)`; commands/queries; routes `GET/POST /cases`, `PATCH /cases/{id}`, `POST /cases/{id}/close` (reads `hr.case.read`, writes `hr.case.manage`), `GET /probation-ending` (`hr.employee.read`, `within_days: int = 30`; `probation_ending` = `probation_end__isnull=False, probation_end__gte=today, probation_end__lte=today+within_days`, excluding terminated). Add the two case permissions + `hr_admin` grants to `manifest.json`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR cases + probation-ending list (hr slice 4)`).

> **Ruling (case-notes gating):** reads are gated on `hr.case.read` and writes on `hr.case.manage`. A holder of `hr.case.manage` alone cannot list/read cases (no `hr.case.read`), so they never receive `notes` — the DTO's `include_notes` flag enforces this even on the create/update responses (a manage-only caller's create/update response omits `notes`). This keeps confidential notes strictly behind `hr.case.read`, matching the spec's "case notes without `hr.case.read`". — If wrong (product wants manage⇒read): a one-line grant change; cheap.

---

## After all tasks
- Full backend suite green on real Postgres; Slices 1–3 behavior unchanged; the checklist spawn handlers run through the inbox dispatcher and are idempotent on replay.
- **Security-review** the new permissions (`hr.checklist.manage`, `hr.document.read|manage`, `hr.case.read|manage`), the case-notes confidentiality gating, and the document/checklist-item IDOR scoping before opening the PR.
- Post-merge: `migrate_schemas --tenant` (hr `0012`–`0016`). Lifecycle spawns + expiry/probation reports activate per enabled module.

## Notes / deferred
- ESS own-document / own-policy / own-case reads (employee sees their own) land with the ESS boundary in **Slice 5**; Slice 4 gates these on the new HR permissions.
- `hr.document.expiring` event publication is optional (design §J) — deferred; Slice 4 ships the expiry **report** endpoint instead.
- F10 (files) wiring behind `file_ref`, F8 (multi-step workflow) for checklist approvals, and the HR-settings-driven expiry/probation default windows are later follow-ups.
- The analytics reporting suite (headcount/turnover/tenure/leave-utilization) is **Slice 5**; Slice 4 ships only the two compliance-specific lists (document-expiring, probation-ending).
