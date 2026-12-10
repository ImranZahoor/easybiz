# HR-core Slice 5 — self-service + reporting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close out HR-core with employee self-service (ESS: `PATCH /me` restricted to personal-contact fields), manager self-service (MSS: a manager sees their direct + transitive reports via the `manager_id` chain), and the HR reporting suite (headcount, turnover, tenure, leave-utilization).

**Architecture:** Extends the `hr` module (`easybiz/modules/hr`) from Slices 1–4, mirroring its conventions. ESS edits route through a narrow `MePatch` DTO that structurally admits ONLY the safe personal-contact fields (decision #4). MSS scoping is computed inside HR's own query layer from the `manager_id` chain (decision #1 — no cross-module org-scope sync in v1); `hr.*.read_all` holders bypass the manager filter. Reports are read-only aggregates gated on a new `hr.report.read`.

**Tech Stack:** Django 6.1 + django-tenants + django-ninja + Postgres; tests on real Postgres via `provision(modules=(...))` / `synced`.

**Spec:** `docs/superpowers/specs/2026-12-10-easybiz-hr-core-design.md` (§A Self-service ESS/MSS; §I Reporting & analytics; §J permissions `hr.report.read`; builder-check **decision #1** MSS manager-subtree via `manager_id` chain inside HR, and **decision #4** ESS editable subset = personal-contact only; "Domain rules" — employees see only their own record unless they hold `read_all`/manage).

## Global Constraints

- Builds on Slices 1–4 (migrations `0001`–`0017`). This slice adds **no new tables** — only a new permission, read aggregates, and the `PATCH /me` + MSS endpoints over existing models. (If a report needs an index, add a migration; otherwise none.)
- House style: **no module docstrings; terse one-line docstrings; minimal comments; imports at top.** Tests on **real PostgreSQL**.
- Follow existing HR conventions: `HrError(status)`; `queries` holds reads; DTOs `ninja.Schema` + `of(...)`; routes gate via `auth=perm("...")`/`authenticated`; in-handler permission checks via the existing `_has(request, code)` helper; `request.auth.id` is the actor; audit via `audit.record`.
- New permission (manifest): `hr.report.read`. `hr_admin` gains it; `hr_manager` gains it. ESS (`PATCH /me`) and MSS (`/me/reports*`) are `authenticated` + own/manager scoping — no new permission (every member may self-serve).
- **ESS editable subset (decision #4, binding):** via `PATCH /me` an employee may edit ONLY: `first_name`, `last_name`, `middle_name`, `preferred_name`, `phone`, `phone_alt`, `personal_email`, `address_line1`, `address_line2`, `city`, `region`, `postal_code`, `country_code`, `emergency_name`, `emergency_phone`, `emergency_relationship`, `photo_ref`, and custom-field values whose `CustomField.employee_editable` is True. **Read-only to ESS** (never writable through `/me`): `employee_no`, `user_id`, `email`, `date_of_birth`, `gender`, `nationality`, `org_unit_id`, `position_id`, `manager_id`, `status`, `hire_date`, `termination_date`, `probation_end`, `bank_ref`, and any non-employee-editable custom field. Self-editable bank/identity/employment is a payroll-fraud vector — the restriction is enforced structurally (the `MePatch` DTO contains only the safe scalar fields) AND for custom fields (reject keys whose field is not `employee_editable`).
- **MSS scoping (decision #1, binding):** a manager's "reports" = the transitive closure of employees whose `manager_id` chain leads to the manager's own employee id, computed in HR's query layer (guard against cycles). `hr.*.read_all` holders are not narrowed. No core `org_userscope` sync in v1.
- No `hr_` foreign key to another module's table.
- **Security-review the ESS `PATCH /me` editable-subset boundary AND the MSS manager-scope queries before the PR** (standing rule + decision #4 explicitly calls for it).
- `gh auth switch --user ImranZahoor`; branch `hr-slice5` is **stacked on `hr-slice4`** (rebase onto main after #109–#112 merge: `git rebase --onto main hr-slice4 hr-slice5`); commit/push only when asked; NO co-author/attribution/emoji lines.

## Review Focus

- **ESS cannot escalate** — `PATCH /me` ignores/rejects any attempt to change `org_unit_id`, `position_id`, `manager_id`, `status`, `employee_no`, `email`, `bank_ref`, `hire_date`, `termination_date`, or `user_id`; a request body carrying those leaves them unchanged (the field is simply not on `MePatch`). A non-employee caller → 404. (Task 1)
- **ESS custom-field gate** — `PATCH /me` accepts a custom value only when its `CustomField.employee_editable` is True; a non-editable (or unregistered) key → 422, and the stored `custom` map is otherwise preserved (a partial custom patch merges, doesn't wipe other keys). (Task 1)
- **MSS transitive + cycle-safe** — `GET /me/reports` returns direct AND indirect reports (A→B→C: A sees B and C), excludes the manager themselves, and terminates on a cycle without infinite-looping. A caller with no reports gets `[]`. (Task 2)
- **MSS does not leak upward/sideways** — a manager sees only their own subtree, never peers or their own manager; `hr.*.read_all` holders are the only ones who see everyone. (Task 2)
- **Report correctness** — headcount counts active employees grouped as asked; turnover counts hires (by `hire_date`) and terminations (by `termination_date`) strictly within `[start, end]`; tenure derives from `hire_date` vs today; leave-utilization sums balances/used per type. Empty tenant → zeroed/empty, not an error. (Tasks 3–4)
- **Report auth** — every `/reports/*` endpoint is `hr.report.read`-gated; a token without it → 403. (Tasks 3–4)

---

## Task 1: ESS — `PATCH /me` (editable-subset)

**Files:** modify `easybiz/modules/hr/{types,commands,api}.py` (+ `queries.py` if needed). Test: `tests/test_hr_ess_me.py`.

**Interfaces:**
- Produces: DTO `MePatch` (ONLY the safe fields, all optional) + optional `custom: dict | None = None`; `commands.update_own_profile(employee_id, changes, custom, actor_id) -> EmployeeOut`.
- Consumes: existing `queries.employee_for_user`, `queries.list_custom_fields`, `commands.validate_custom` (Slice 1), `EmployeeOut`.

**`MePatch` fields (all `| None = None`):** `first_name, last_name, middle_name, preferred_name, phone, phone_alt, personal_email, address_line1, address_line2, city, region, postal_code, country_code, emergency_name, emergency_phone, emergency_relationship, photo_ref` — plus `custom: dict | None = None`. **No other field exists on the DTO.**

**`update_own_profile`:** load the employee (caller's own, resolved in the route); apply only the scalar keys present (`model_dump(exclude_unset=True)` minus `custom`); for `custom`, validate each key: the key must be a registered `CustomField` with `employee_editable=True` else `HrError("field {k} is not employee-editable", 422)` (unregistered key → 422 via existing `validate_custom` semantics), then **merge** into the existing `employee.custom` (preserve keys the patch doesn't mention); save; audit `hr.employee.self_updated`; no `hr.employee.updated` event required (ESS edits are low-stakes contact changes) — but publishing it is acceptable if simpler; pick one and note it.

- [ ] **Step 1: Write failing tests** — a member linked to an employee `PATCH /api/hr/me` with `{phone, address_line1, emergency_name}` → 200, fields updated, `GET /me` reflects them. A body also carrying `{"org_unit_id": <other>, "status": "terminated", "bank_ref": "x", "email": "e@x"}` → those are **unchanged** (ignored — not on the DTO). A custom patch `{custom: {editable_key: "v"}}` where `editable_key.employee_editable=True` → stored and merged (an existing non-patched custom key survives); a custom patch with a `employee_editable=False` key → 422; an unregistered custom key → 422. `PATCH /me` by a caller who is not an employee → 404.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `MePatch` DTO; `update_own_profile`; route `PATCH /me` (`authenticated`) — resolve `queries.employee_for_user(request.auth.id)` (404 `"not an employee"`), then `commands.update_own_profile(employee.id, data.model_dump(exclude_unset=True, exclude={"custom"}), data.custom, request.auth.id)`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR ESS self-service PATCH /me (hr slice 5)`).

## Task 2: MSS — manager reports scoping

**Files:** modify `easybiz/modules/hr/{queries,api}.py`. Test: `tests/test_hr_mss_reports.py`.

**Interfaces:**
- Produces: `queries.report_ids_for_manager(manager_employee_id) -> set[UUID]` (transitive reports via `manager_id`, cycle-safe, excludes the manager); `queries.employees_by_ids(ids)`; routes `GET /me/reports`, `GET /me/reports/leave`.

**`report_ids_for_manager`:** load all `(id, manager_id)` pairs for the tenant once; BFS/DFS from `manager_employee_id` following `manager_id → id` edges; maintain a `visited` set so a cycle terminates; return the set of reachable employee ids excluding the start id.

- [ ] **Step 1: Write failing tests** — build A (manager) ← B (manager_id=A) ← C (manager_id=B) ← D (manager_id=C); the member linked to A `GET /api/hr/me/reports` → returns B, C, D (transitive), not A. A peer E (manager_id=A sibling of B) also appears for A but E's own `/me/reports` is empty. Introduce a cycle (X.manager=Y, Y.manager=X) and assert the query returns without hanging. `GET /me/reports/leave` returns leave requests belonging to the caller's reports (seed a pending request for B; A sees it; C does not see B's). A caller who is not an employee → 404; a manager with no reports → `[]`.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `report_ids_for_manager` (iterative, cycle-safe); `employees_by_ids`; routes `GET /me/reports` (`authenticated`; resolve own employee → 404 if none; return employees whose id ∈ report set), `GET /me/reports/leave?status=` (`authenticated`; leave requests for those report ids, default to all, filterable). Reuse `EmployeeOut`/`LeaveRequestOut`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR MSS manager-reports scoping (hr slice 5)`).

## Task 3: Reports — headcount + turnover

**Files:** modify `easybiz/modules/hr/{types,queries,api}.py`, `manifest.json`. Test: `tests/test_hr_reports_headcount_turnover.py`.

**Interfaces:**
- Produces: `queries.headcount(group_by)` (group_by ∈ `status|org_unit|position`), `queries.turnover(start, end)`; DTOs `HeadcountRowOut` (`{key, count}`), `TurnoverOut` (`{hires, terminations, net}`).

- [ ] **Step 1: Write failing tests** — seed employees across two org units + statuses; `GET /api/hr/reports/headcount?group_by=status` (`hr.report.read`) → rows summing to the employee count, grouped by status; `?group_by=org_unit` groups by `org_unit_id`; `?group_by=position` by `position_id`. `GET /api/hr/reports/turnover?start=2026-01-01&end=2026-06-30` → `hires` = employees with `hire_date` in range, `terminations` = employees with `termination_date` in range, `net = hires - terminations`; an out-of-range hire/termination is excluded. A token without `hr.report.read` → 403. Empty tenant → empty rows / zeros, not an error.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `headcount` (ORM `values(group_field).annotate(Count)`), `turnover` (two filtered counts); DTOs; routes `GET /reports/headcount?group_by=status` (validate `group_by`, default `status`), `GET /reports/turnover?start=&end=` (both dates required → 422 if missing). Add `hr.report.read` to `manifest.json`; `hr_admin` + `hr_manager` gain it.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR headcount + turnover reports (hr slice 5)`).

## Task 4: Reports — tenure + leave-utilization

**Files:** modify `easybiz/modules/hr/{types,queries,api}.py`. Test: `tests/test_hr_reports_tenure_leave.py`.

**Interfaces:**
- Produces: `queries.tenure(today)` (per active employee: days since `hire_date`), `queries.leave_utilization(year)`; DTOs `TenureOut` (`{employee_count, average_days, buckets}` where buckets group `<1y / 1-3y / 3-5y / 5y+`), `LeaveUtilizationRowOut` (`{leave_type_code, total_balance, approved_days}`).

- [ ] **Step 1: Write failing tests** — seed employees with varied `hire_date`s; `GET /api/hr/reports/tenure` (`hr.report.read`) → `employee_count` = active employees, `average_days` ≈ mean of (today − hire_date), and the buckets partition the population (sum of bucket counts == employee_count). `GET /api/hr/reports/leave-utilization?year=2026` → one row per leave type that has balances/approved requests: `total_balance` = sum of `LeaveBalance.balance` for the year, `approved_days` = sum of `working_days` over `approved` `LeaveRequest`s whose `start_date` is in that year. A token without `hr.report.read` → 403. Empty tenant → `employee_count=0`, `average_days=0`, empty utilization.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `tenure` (iterate active employees, compute day deltas + bucketize), `leave_utilization` (aggregate `LeaveBalance` by type + sum approved `LeaveRequest.working_days` by type for the year); DTOs; routes `GET /reports/tenure` and `GET /reports/leave-utilization?year=` (default current year — pass it from the route since `date.today()` is allowed in app code) (`hr.report.read`).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR tenure + leave-utilization reports (hr slice 5)`).

---

## After all tasks
- Full backend suite green on real Postgres; Slices 1–4 behavior unchanged.
- **Security-review** the ESS `PATCH /me` editable-subset boundary (no privilege/identity/bank/employment field writable; custom-field gate) and the MSS manager-scope queries (no upward/sideways leak; cycle-safe) before opening the PR.
- Post-merge: no new migration expected (reads only) — if one was added for an index, `migrate_schemas --tenant`. HR-core is feature-complete after this slice.

## Notes / deferred
- The document-expiry and probation-ending lists already shipped in Slice 4 (under `hr.document.read` / `hr.employee.read`); this slice adds the analytics reports (headcount/turnover/tenure/leave-utilization) under `hr.report.read`. A later cleanup can unify all read aggregates under `/reports` if desired.
- CSV/JSON export of reports (design §I) reuses the platform's export conventions — deferred to a platform-export follow-up; this slice returns JSON aggregates.
- Publishing HR org/manager assignment into core `org_userscope` (so core ABAC org-scoping sees HR's manager tree) is a future slice (decision #1 keeps MSS inside HR for v1).
- Satellite modules (Recruitment, Performance, Benefits) remain recorded for later, after HR-core.
