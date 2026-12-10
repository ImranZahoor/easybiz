# easybiz HR — complete HR solution (HR-core module + satellite roadmap)

> Design document. A talented backend engineer who knows this codebase's module
> conventions should be able to plan from this without coming back to the owner.
> Expands and supersedes **ERP-CORE-SPEC.md §F1** (which specced a slim HR). The
> owner's decision (2026-12-10) is a **complete HR solution**, packaged as an
> **HR-core module now** plus **Recruitment / Performance / Benefits** recorded as
> future sibling modules.

## Intent & why

easybiz has a complete platform (tenancy, modules v2, authz v2, settings, org tree,
events, API conventions, the Timesheets reference module) but only one real business
module. HR is the first substantial business module and the one everything else leans
on: Payroll, Recruitment, Performance, Timesheets, and more all need "who is an
employee, what's their org unit, are they active." So HR is built as the **employee
system of record** and the source of the `EmployeeProvider` capability.

The owner wants a **complete, versatile HR management solution** that works for **any
business domain** and is a **well-behaved platform module** — installable, enable/disable
with data kept, and functional **with or without** its optional dependencies.

## Goals

- A **core HRIS** that a real company could run on: employee master, organization &
  positions, employment records & history, leave & absence, employee/manager
  self-service, lifecycle (onboarding/offboarding), compliance & HR cases, and HR
  reporting.
- **Versatile across domains** via admin-configurable leave types, work calendars,
  positions, and **custom fields** (so a hospital, an agency, and a factory all fit).
- A **clean capability surface** (`EmployeeProvider` and friends) so other modules
  consume HR without coupling to its tables.
- **Standalone-correct**: HR enables and runs with no other business module present,
  and degrades gracefully when its soft deps (F6/F7/F8/F9/F10) are absent.

## Non-goals (this build)

- **Recruitment/ATS, Performance, Benefits** — recorded below as future modules; not built now.
- **Payroll** — already its own module (F2); HR holds employment data, Payroll owns pay.
- **A full workflow engine, file storage, custom-field engine, numbering series,
  notification delivery** — these are core features F6–F10, built on their own later. HR
  ships with fallbacks and adopts them when they exist.
- **The HR admin frontend** — this document scopes the **backend module**. A React admin
  surface for HR (screens for employees, leave, org, etc.) is a **planned follow-up phase**,
  consistent with how every other module shipped (backend first, UI later). Called out as
  my scoping call, not the owner's.

## Anti-goals (would make this a failure even if it "works")

- An HR module that **hard-requires** F6–F10 to enable (defeats the platform's with/without
  promise).
- Foreign keys from `hr_` tables into another module's tables (breaks independent
  install/uninstall).
- Baking one country/industry's rules in (e.g. a fixed leave policy) — kills versatility.
- Leaking one tenant's employees to another.

## Constraints (platform rules — all binding)

- New module `easybiz/modules/hr`, id `hr`, version `0.1.0`; tenant-schema tables prefixed
  `hr_`; manifest v2 validates; migrations generated; installable + enable/disable (data kept
  on disable, like Timesheets).
- House style: `queries.py`/`commands.py` (or `service.py`) choke point; no domain logic in
  handlers; a write owns its transaction; terse docstrings; backend tests on **real Postgres**.
- Authz is core (F14): RBAC roles + ABAC; managers are scoped to their org subtree via ABAC.
- Events via the outbox (M5); published in the same transaction as the change; handlers
  idempotent and replayed on enable.
- **Soft deps only**; hard deps: none.

## Architecture & packaging

**HR-core module** (this build) owns areas **A, B, C-integration, D, H, I, J** from the
brainstorm. The heavy adjacent domains become **separate sibling modules that depend on HR**
and consume `EmployeeProvider`, each independently installable:

- **Recruitment / ATS** (`recruitment`) — requisitions → candidates → offers → **hire creates an HR employee**.
- **Performance** (`performance`) — goals/OKRs, review cycles, 1:1s, competencies.
- **Benefits** (`benefits`) — plans, enrollment, dependents (pairs with Payroll for deductions).

This mirrors how Payroll is already a separate module depending on HR, keeps each piece
installable, and stops HR from becoming a monolith. Their full feature lists are recorded at
the end so the "complete solution" intent is preserved.

## Soft-dependency strategy (the heart of "works with or without")

F3 (org) is **already built** — HR uses `org_unit_id` for real. The rest are soft; HR ships
with a fallback and **adopts the capability when the dep lands** (a thin follow-up slice, per
dep). HR never hard-requires any of them.

| Dep | HR-first fallback (now) | Adopts later |
|---|---|---|
| **F7 Numbering** | manual `employee_no` (unique, admin-entered) | auto-generated series via `Numbering` capability |
| **F6 Custom fields** | a JSON `custom` column on employee (+ a tenant-level key registry in HR settings) — delivers "any domain" now, like the ABAC attribute pattern | first-class typed custom fields |
| **F8 Workflow** | single-step approval (the employee's `manager_id`, or a `hr.leave.approve` holder) approves/rejects | multi-step approval chains via `WorkflowEngine` |
| **F10 Files** | document **metadata + expiry** rows (name, kind, issued/expiry dates, `file_ref` null); compliance alerts run on metadata | real upload/storage behind `file_ref` |
| **F9 Notifications** | HR **publishes events**; nothing else required | events surfaced in the notifications panel / email |

Rule: HR consumes each capability via `capabilities.get(X, optional=True)` — present ⇒ richer,
absent ⇒ fallback. Capability contracts for F6–F10 don't exist yet, so today HR implements the
fallbacks directly; the adoption slices wire them through the capability once those modules exist.

## HR-core feature design

### A · Core HR (the spine)
- **Employee master** — profile (names, email, phone, DOB, gender optional, address,
  emergency contact, bank ref), `employee_no`, `user_id` (optional link to a core user;
  unique among non-terminated), `org_unit_id` (F3), `position_id`, `manager_id` (by value),
  `status` (`active | on_leave | terminated`), `hire_date`, `termination_date`, photo
  (metadata), and a **`custom` JSON** map for domain-specific fields.
- **Organization & positions** — `hr_position` (title, grade, is_active); reporting line via
  `manager_id`; headcount/org views derived; org units come from core F3.
- **Employment records & history** — `hr_contract` (kind, dates, weekly_hours; pay lives in
  Payroll). An **`hr_employment_event`** log captures hires, transfers (org unit/position
  change), promotions (grade change), status changes, and terminations — the employee's
  timeline, each row `{employee, kind, effective_date, from→to, note, actor}`.
- **Custom fields (versatility)** — admin registers custom field keys (name, type, options)
  in HR settings; values stored in the employee `custom` JSON; validated on write. Interim
  for F6.
- **Self-service** — ESS: an employee reads/edits a safe subset of **their own** record,
  sees their leave balances/history, and raises requests. MSS: a manager sees **their org
  subtree's** employees + pending approvals (ABAC-scoped).

### B · Leave & absence
- **Leave types** — `hr_leavetype` (code, name, `paid`, `requires_approval`, accrual config:
  `accrual_rate`, `accrual_period`, `carryover_cap`, `max_balance`, `allow_negative`). Fully
  configurable per tenant → any domain.
- **Balances & accrual** — `hr_leavebalance` per employee+type+year; a dated accrual run (a
  command; later a scheduled job via F11) credits balances pro-rata; requests debit on approval.
- **Requests + approval** — `hr_leaverequest` (type, start/end, `half_day` flags, status
  `pending|approved|rejected|cancelled`, `decided_by`, `reason`); single-step approval
  (fallback for F8); overlap rejected; self-approval forbidden; terminated employees can't
  request. Publishes `hr.leave.approved`.
- **Work calendars & holidays** — `hr_calendar` + `hr_holiday` (per-region); working-day math
  excludes weekends/holidays when computing leave duration. Default calendar per tenant.
- **Absence** — unpaid/sick captured as leave types; no separate table.

### C · Time & attendance (integration)
- **Timesheets soft-dependency** (existing, keep): Timesheets consumes `EmployeeProvider` —
  when HR is on, entries require an `active` employee; the `hr.employee.terminated` handler
  drops that user's future draft entries. Work schedules/shifts and clock-in attendance are
  **noted as a later extension**, not built now (Timesheets already covers logged time).

### D · Lifecycle
- **Onboarding / offboarding checklists** — `hr_checklist_template` (named, ordered items with
  `assignee_role`) + `hr_checklist_run` + `hr_checklist_item` (per employee, status). A hire
  spawns the onboarding run; a termination spawns the offboarding run. Generic enough for any
  company's process.
- **Termination** — sets status + `termination_date`, publishes `hr.employee.terminated` in one
  transaction; spawns offboarding; (core) membership removal clears `user_id`.
- **Probation** — `probation_end` on the contract/employee; a report lists employees whose
  probation is ending.

### H · Compliance & cases
- **Documents (metadata + expiry)** — `hr_document` (employee, `kind`, `name`, `issued_date`,
  `expiry_date` null, `file_ref` null until F10). An **expiry report/alert** surfaces documents
  within N days of expiry (visas, right-to-work, certifications).
- **Policy acknowledgements** — `hr_policy` + `hr_policy_ack` (employee acknowledged a policy
  version at a time).
- **HR cases** — `hr_case` (employee, `kind` grievance/disciplinary/other, status, confidential
  notes gated by a permission, opened/closed, actor). Access tightly permissioned.

### I · Reporting & analytics
- Read endpoints/aggregates: **headcount** (by org unit/status/position), **turnover** (hires
  vs terminations over a period), **tenure**, **leave utilization/balances**, **demographics**
  (from available fields), **document-expiry**, **probation-ending**. Org-chart data from
  employee + org unit + manager links. Exports (CSV/JSON) reuse the platform's conventions.

### J · Platform / cross-cutting
- **Capability `EmployeeProvider`** (extends the F1 contract): `get(employee_id)`,
  `find_by_user(user_id)`, `list_active(on, org_unit_id=None)` returning `EmployeeInfo`
  (id, number, full_name, email, user_id, org_unit_id, position_id, status, hire_date,
  termination_date). Possibly a second capability `LeaveProvider` (`is_on_leave(user_id, on)`)
  for Payroll/Timesheets later — **noted, not required now**.
- **Permissions**: `hr.employee.read|manage`, `hr.contract.read|manage`, `hr.leave.request|
  approve|read_all`, `hr.position.manage`, `hr.document.read|manage`, `hr.case.read|manage`,
  `hr.report.read`, `hr.settings.manage`.
- **Default roles**: `hr_admin` (all), `hr_manager` (employee.read within org subtree,
  leave.approve, leave.read_all, report.read), `hr_employee` (leave.request + own record only).
- **ABAC**: managers scoped to their org subtree (reuse the org-scope machinery); `read_all`
  vs own-only enforced in `authorize()` call sites.
- **Events published**: `hr.employee.hired|updated|terminated`, `hr.leave.approved`,
  `hr.document.expiring` (optional). **Subscribes**: `core.membership.removed` → clear `user_id`
  (don't delete the employee).
- **Settings** (HR namespace, reuses F5): default calendar, leave year start, probation default,
  custom-field registry, document-expiry alert window.

## Domain rules (binding; each gets a test)

- Terminate sets status + `termination_date` + publishes the event in one transaction; a
  terminated employee can't request leave or be linked to a new user.
- A core user maps to **at most one** non-terminated employee.
- Leave periods may not overlap for one employee; approver ≠ requester; `requires_approval=false`
  types auto-approve; working-day math honors the calendar.
- Contract data hidden without `hr.contract.read`; case notes without `hr.case.read`; employees
  see only their own leave/record unless they hold the `read_all`/manage permission.
- Tenant isolation: tenant A's employees invisible to tenant B.
- `capabilities.get(EmployeeProvider)` resolves only while HR is enabled for the tenant;
  `optional=True` returns `None` otherwise (existing mechanism).
- No `hr_` foreign key to another module's table; events published while a subscriber is
  disabled are parked and replayed on enable.

## API surface (`/api/hr`, django-ninja)

Employees (`GET/POST /employees`, `GET/PATCH /employees/{id}`, `POST /employees/{id}/terminate`,
`GET /me`); positions CRUD; contracts per employee; employment-events `GET /employees/{id}/history`;
leave types CRUD; leave (`POST /leave`, `POST /leave/{id}/approve|reject|cancel`,
`GET /leave?employee_id=&status=`, `GET /leave/balances`); calendars/holidays CRUD; documents per
employee + `GET /documents/expiring`; checklists (templates + runs); cases CRUD (permissioned);
reports (`GET /reports/headcount|turnover|...`). All behind the permissions above.

## Recorded for later — satellite modules (full-featured when built)

**Recruitment / ATS** (`recruitment`, depends on `hr`): job requisitions & approvals; job
postings (internal/external); candidate profiles & sourcing; application pipeline/stages;
screening & scorecards; interview scheduling & feedback; offers & approvals; **offer accept →
create HR employee**; talent pool; recruiting analytics (time-to-hire, funnel).

**Performance** (`performance`, depends on `hr`): goals/OKRs with check-ins; review cycles &
templates; self/manager/peer/360 reviews; rating scales & calibration; 1:1s & continuous
feedback; competency/skills framework; development plans; performance analytics. Learning &
training records (certifications, courses) may live here or split into an `lms` module.

**Benefits** (`benefits`, depends on `hr`, pairs with Payroll): benefit plans & tiers; open
enrollment windows; employee enrollment & dependents/beneficiaries; life events; cost sharing;
feeds deductions to Payroll; benefits reporting.

## Decisions settled in the builder-check (my calls — owner to sanity-check)

1. **Manager scoping (MSS).** A manager sees their **direct + transitive reports**, computed
   **inside HR's own query/authz layer** from the `manager_id` chain — HR does **not** auto-sync
   core `org_userscope` rows in v1. This delivers "managers see their reports" automatically
   without a fragile cross-module sync. (A later slice can publish HR org/manager assignment into
   core org-scope once ABAC org-scoping expands.) `hr.*.read_all` holders bypass the manager
   filter.
2. **`on_leave` + `EmployeeProvider.list_active`.** `list_active(on, org_unit_id=None)` returns
   **every not-terminated employee** as of `on` — so Payroll pays on-leave staff and Timesheets
   gates only on employment, which is the correct payroll/timesheet semantics. `on_leave` is a
   **derived display sub-state** (an approved leave covers the date), **not** a stored
   status-transition job in v1 (no scheduler needed); `status` stored values are effectively
   `active | terminated`, with `on_leave` surfaced on read.
3. **Leave validation uses the `LeaveValidator` extension point.** Platform spec F17 §4a names HR
   leave validation as the first adopter of the extension-point machinery (merged in F17b). HR
   declares a `LeaveValidator` extension point and **fans leave validation out to registered
   validators**; HR's own rules (overlap, self-approval, terminated, balance, calendar) are the
   built-in validator. This is the public surface other modules extend — it goes in the manifest
   (`extension_points`) and `contracts.py`.
4. **ESS editable subset.** Via `GET/PATCH /me`, an employee may self-edit **personal-contact
   fields only**: first/last name, phone, address, emergency contact, photo, and any
   custom field marked employee-editable. **Read-only to ESS** (manage-permission only):
   `employee_no`, `email`, `org_unit_id`, `position_id`, `manager_id`, `status`, bank ref,
   contract, hire/termination dates. Rationale: self-editable bank/identity is a payroll-fraud
   vector. **Security-review the ESS authz boundary before that PR** (standing rule).

## Delivery plan (ordered slices — one PR each, complete + runnable + independently reviewable)

Each slice is a shippable increment: it enables, runs, and is testable on its own; it follows the
standing build rules (real-Postgres tests, `queries`/`commands` split, manifest validates,
enable/disable with data kept). A slice gets its own implementation plan (superpowers:writing-plans)
just before it's built.

1. **HR skeleton + employee master + positions.** The `hr` module (manifest v2, app, permissions,
   default roles), installable + enable/disable (data kept). `hr_employee` + `hr_position` + their
   CRUD, `GET /me`, the `custom` JSON field + custom-field registry (HR settings). Events
   `hr.employee.hired|updated`; subscribes `core.membership.removed` (clears `user_id`). *Runnable:
   enable HR, manage employees + positions.*
2. **Employment records + `EmployeeProvider` + Timesheets integration.** `hr_contract`,
   `hr_employment_event` (history), the terminate flow (status/`termination_date`/
   `hr.employee.terminated` in one txn). The `EmployeeProvider` capability. Timesheets soft-dependency
   wiring + the with/without-HR + replay tests (the capability's proof). *Runnable: contracts,
   termination, Timesheets gating on employment.*
3. **Leave & absence.** `hr_leavetype`, `hr_leavebalance` (+ accrual command), `hr_leaverequest`,
   `hr_calendar`/`hr_holiday`; leave config + request/approve/reject/cancel + balances + working-day
   math; the **`LeaveValidator` extension point** with HR's rules as the built-in validator. Publishes
   `hr.leave.approved`. *Runnable: configure + run the full leave cycle.*
4. **Lifecycle + compliance.** Onboarding/offboarding checklist templates + runs (spawned on
   hire/terminate), probation; `hr_document` (metadata + expiry) + the expiry report, `hr_policy`/
   `hr_policy_ack`, `hr_case` (permissioned). *Runnable: checklists fire on lifecycle events,
   expiry alerts, cases.*
5. **Self-service + reporting.** ESS (`GET/PATCH /me` with the editable-subset boundary) and MSS
   (manager-reports scoping via the `manager_id` chain + ABAC); the reports
   (headcount/turnover/tenure/leave-utilization/document-expiry/probation-ending). *Runnable:
   employees + managers self-serve; HR reporting.* **Security-review the ESS/MSS authz before this PR.**

## What's left to the builder

- Exact column types, nullability, indexes, and migration order for the `hr_` tables above.
- The precise `queries.py`/`commands.py` split and function signatures per area.
- Accrual algorithm specifics (rounding, pro-rata on hire/termination, carryover at year end).
- The working-day/duration calculation against calendars.
- ABAC policy wiring for manager-org-subtree scoping (reuse org-scope helpers).
- Test matrix fulfilling every rule above, on real Postgres, including the Timesheets
  with/without-HR integration and the enable/disable/data-kept lifecycle.
- The manifest (`requires: []`, `optional`/`consumes`/`provides: [EmployeeProvider]`,
  `permissions`, `publishes`, `subscribes`) and contract-kit (F17) run.
