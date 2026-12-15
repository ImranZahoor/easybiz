# HR Module — Status

**As of:** 2026-12-16 · **Module:** `easybiz/modules/hr` (id `hr`) · **Frontend:** `frontend/apps/shell` (HRMS screens under `/hrms`, ESS under `/my-hr`)

A living status record for the HR module: what has shipped, what is deferred, and why. The
authoritative record of *how* each item shipped is the merged PR; this page is the index. Keep it
updated when HR work lands on `main`.

Legend: ✅ shipped · ⏸ deferred by decision · ⛔ blocked on a dependency

---

## Backend — HR-core (✅ complete)

Delivered in 5 stacked slices, all merged to `main`; design in
`docs/superpowers/specs/2026-12-10-easybiz-hr-core-design.md`.

| Area | Status | PR |
|---|---|---|
| Slice 1 — module skeleton, employee master, positions, custom-field registry | ✅ | #109 |
| Slice 2 — contracts, employment-event history, terminate, `EmployeeProvider`, Timesheets integration | ✅ | #110 |
| Slice 3 — leave & absence (types, calendars/holidays, `LeaveValidator` extension point, requests, accrual, balances) | ✅ | #111 |
| Slice 4 — lifecycle & compliance (checklist templates/runs, documents+expiry, policies+acks, cases, probation) | ✅ | #112 |
| Slice 5 — ESS `/me`, MSS `/me/reports*`, analytics reports (`hr.report.read`) | ✅ | #113 |
| Follow-ups — unique HR policy DTO names + HR menu entries; `probation_end` on create/update; `holiday_count`; `AccrualRun` record + list | ✅ | #114, #115, #116, #117 |
| Seed standard HR defaults on module enable (7 leave types, Mon–Fri calendar, onboarding/offboarding checklist templates) | ✅ | #127 |

~850 pytest tests on real PostgreSQL. Enable/disable keeps data; events published to the outbox.

---

## Frontend — HRMS (✅ feature-complete for v1 + extensions)

v1 shipped in #118; everything below extends it. All merged to `main`.

| Screen / feature | Status | PR |
|---|---|---|
| v1 foundation — HR hooks regen, backend-driven HR nav (People / Leave / HR Settings), My HR ESS area, shared `DateField` + HR `StatusChip` statuses | ✅ | #118 |
| Employees directory + Employee detail (Profile, Employment+contracts+history+terminate, Education/Experience, Documents) | ✅ | #118 |
| Positions · Custom fields (incl. "Filled = N / total" usage column) | ✅ | #118 |
| Leave types · Work calendars + holidays · Leave inbox (approve/reject) · ESS My profile · My leave | ✅ | #118 |
| Accrual run (under Leave) + HR Settings collapsed by default | ✅ | #119 |
| HR settings namespace (expiry window + probation default) | ✅ | #120 |
| Compliance — Documents + expiry dashboard (column-level filters) | ✅ | #121 |
| Cases — list + detail panel + close (confidential notes gated by `hr.case.read`) | ✅ | #122 |
| Reports — headcount / turnover / tenure / leave-utilization | ✅ | #123 |
| My team (MSS) — roster, team leave, approvals | ✅ | #124 |
| Link a user account to an employee ("Linked user account" field; user ⊆ employee) | ✅ | #125 |
| Checklist templates (templates + ordered items) | ✅ | #126, #129 |
| Policies — register + acknowledgement progress ("X of Y" + outstanding) | ✅ | #128 |
| ESS — My profile Policies card reflects prior acks; My checklist tab (self-complete items) | ✅ | #130, #131 |
| Consistent action-button labels (no ellipses; Remove = detach / Delete = destroy; "New X" toolbar + "Save" form) | ✅ | #132 |
| Employee detail — Checklists / Leave / Cases oversight tabs (read-only, permission-gated) | ✅ | #133 |
| Avatar / user-menu dropdown redesign (theme moved out of Account → Preferences into the menu) | ✅ | #134 |
| Polish — on-leave derived status chip (approved leave covering today, gated on `hr.leave.read_all`) + HR nav badge counts (Leave-inbox pending, Compliance expiring-docs) | ✅ | #135 |

~850 vitest tests. House rules: DataGrid column-level filters (not toolbar dropdowns); add/edit
forms in a right `SidePanel`; the list's Add button in the DataGrid `actions` slot.

---

## Deferred / blocked

| Item | Status | Reason |
|---|---|---|
| Document-metadata **file upload** + employee/user **profile-picture upload** | ⛔ | Waits on platform **F10 Files** — no object storage yet; `file_ref`/`photo_ref` are placeholder fields; avatar is initials-only. |
| Policies **"Send reminder"** | ⛔ | No notification-delivery mechanism — the bell panel is derived client-side from audit/summary data; there is no per-user notification store or email. |
| **Country / industry-tailored** onboarding seeding | ⏸ | Global defaults seed on enable (#127); tailored seeding belongs with broader tenant onboarding. |
| **Server-side / keyset pagination** for HR lists | ⏸ | Client-side paging shipped; server paging deferred (keyset planned, e.g. audit logs first). |
| **Report CSV / JSON export** | ⏸ | Reports render on-screen; export is future work. |
| Policy **per-row inline ack count** on the list | ⏸ | Deliberately avoided as an N+1; per-policy progress already shows in the detail panel. Needs a backend aggregate endpoint. |

---

## Out of scope (future modules)

Satellite HR modules — **Recruitment**, **Performance**, **Benefits** — are recorded for later and
not part of HR-core. **F2 Payroll** is held until after HR.
