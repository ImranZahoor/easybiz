# HR Grade catalog (+ optional Cadre / job family) — design

**Status:** design, pending human approval. Part of the HR module. Motivated by the overtime-eligibility work (attendance keys off grade) and the need to make grade a real, attribute-bearing entity rather than a free-text string.

## Intent & why

Today "grade" is a single **free-text string** on `Position.grade` (max 50). It feeds `EmployeeInfo.grade`, which payroll formulas and attendance overtime eligibility both key on. (There is no `Employee.grade` field — an earlier read mistook `Education.grade`, an unrelated *academic* grade/GPA on the Education model, for a second seniority field. `Education.grade` is live, has its own API, and is **out of scope / untouched** here.) A free-text grade can't be validated, listed, ordered by seniority, or carry attributes, and typos fragment it (e.g. "L6" vs "l6" vs "Grade 6"). As more modules key off grade (attendance OT, payroll bands, future leave quotas), it needs to be a **first-class, managed catalog**.

This also sharpens the HR job-structure vocabulary the business actually uses:

- **Department** = where you sit (already `OrgUnit`).
- **Designation / title** = what the role is called (already `Position.title`).
- **Grade / band / level** = seniority & pay/benefits tier — the driver other modules consume. **This is the gap.**
- **Cadre / job family / stream** = the career family (Technical IC ladder vs Management ladder). No concept today; optional here.

## Goals

- A managed **Grade** catalog in HR: code (unique, **immutable** once created — see below), name, level/order (for seniority sort), description, active.
- `Position` references a Grade (FK); `EmployeeInfo.grade` continues to expose the grade **code string**, so payroll formulas and attendance OT keep working unchanged (they key by code).
- Replace the single free-text `Position.grade` string with the Grade FK. (No other grade field exists to reconcile; `Education.grade` is unrelated and untouched.)
- A data migration that turns existing distinct `Position.grade` strings into Grade rows and repoints positions, with zero behavioural change for payroll/attendance (same code strings).
- Admin CRUD + screen for the Grade catalog, consistent with the other HR config collections (HR SETTINGS group).
- **Optional (phase 2, flagged):** a **Cadre / job family** catalog; `Position` belongs to a cadre; supports dual career ladders.

## Non-goals / deferred

- Changing how payroll or attendance *use* grade (they keep keying on the code string).
- Pay-band / salary-scale modelling per grade (payroll concern; a grade can later be referenced by a payroll pay-band, keyed by code — no HR change needed).
- Leave entitlement by grade (future; would key on grade code).
- The **overtime-eligibility UI-slot** (see "OT eligibility" below) — a separate platform feature; this doc only ensures OT keeps keying on grade cleanly.
- Multi-grade-per-position or effective-dated grade history — a position maps to one grade; changes are edits.

## Anti-goals

- No cross-module coupling: HR owns the Grade (and Cadre) catalog; other modules reference a grade **by its code string** via the existing `EmployeeProvider.grade`. No module stores HR's concepts and HR stores no module's concepts (so **overtime-eligible is NOT a column on Grade** — it stays an attendance-owned policy keyed by grade code).

## Approaches considered

**A — Grade as an HR catalog, referenced by Position; modules keep keying on the code string (chosen).** Minimal blast radius: `EmployeeInfo.grade` stays a string (the code), so payroll/attendance are untouched; only HR gains a managed entity + migration. Clean ownership.

**B — Push grade attributes (OT-exempt, pay band) onto the Grade row.** Rejected: that pulls other modules' concepts into HR (HR would hold "overtime exempt", a payroll/attendance notion) — the coupling we must avoid. Modules keep their own grade-keyed config.

**C — Replace Position.title+grade with a single "job level" matrix.** Rejected: over-models; designation (title) and grade are genuinely distinct axes businesses manage separately.

Chosen: **A** (with Cadre as an optional additive catalog on the same pattern).

## Data model (HR module, tenant schema)

- **`Grade`** — `id`, `code` (unique, **immutable after create**, e.g. "L6", "BPS-17", "W2"), `name`, `level` (int, higher = more senior; for ordering), `description` (blank), `active` (bool).
- **`Position`** — replace `grade` (CharField) with `grade = ForeignKey(Grade, null=True, on_delete=PROTECT)`. (`null=True` so a position without a grade is allowed, as today.)
- No `Employee.grade` exists; nothing to remove. `Education.grade` (academic) is a different model and is left alone.
- **Optional — `Cadre`** (`id`, `code` unique, `name`, `description`, `active`); `Position.cadre = ForeignKey(Cadre, null=True, on_delete=PROTECT)`. Deferred unless chosen.

**Why `code` is immutable:** attendance (`GradeOvertimePolicy.grade`) and payroll formulas reference the grade **by its code string**, by value, with no FK (that's the deliberate no-cross-module-coupling design). Renaming a code would silently orphan those references with nothing to catch it. So the catalog treats `code` as a key: it is set at creation and the edit API/screen does not allow changing it (name/level/description/active are editable); a test asserts this. To "rename" a grade in practice, create a new one and repoint positions.

`EmployeeInfo.grade` (contract, unchanged shape): now `employee.position.grade.code if position and position.grade else None` — still a `str | None`, so **no consumer changes** (payroll formula var `grade`, attendance OT policy keyed by grade code).

## Migration (behaviour-preserving)

Data migration, schema-version-safe (`apps.get_model`):
1. Create a `Grade` row per distinct non-empty `Position.grade` string (code = the string, name = the string, level = 0, active = True).
2. Repoint each `Position` to its matching `Grade` (new FK), then drop the old `grade` string column.

Because grade **codes are preserved verbatim**, `EmployeeInfo.grade` returns the same strings → attendance OT policies (keyed by grade code) and payroll formulas referencing `grade` are unaffected.

Seeding source is **`Position.grade` only** (HR-owned). It is *not* seeded from attendance's `GradeOvertimePolicy.grade` — an HR migration reading an attendance table would itself be a cross-module coupling. Consequence: a grade code that exists only as an attendance OT policy (no position uses it) won't appear in the new picker; its existing OT lookup still works (string match), and an admin can add that grade to the catalog by hand. Accepted.

## Cross-module consumption (unchanged contracts)

- **Attendance** overtime eligibility keeps its `GradeOvertimePolicy` keyed by the grade **code string** (what `EmployeeInfo.grade` returns). Its "grades in use" list (via `EmployeeProvider.list_active`) now yields codes from the catalog. No attendance change required; optionally it could later show grade *names*, but that's cosmetic.
- **Payroll** `prepare_calc` keeps exposing `grade` (the code) as a formula variable. No change.

## OT eligibility UI (the Q1 question) — recorded, not built here

Ownership stays correct: overtime-eligible is an attendance policy keyed by grade code, never a column on the HR Grade. To get the *inline* UX (an "Overtime eligible" control on the HR Grade screen when attendance is enabled) without coupling, the platform would need a **frontend extension-slot**: HR grade/employee/department screens expose a slot; attendance, when enabled, injects a control that reads/writes its own policy API. That slot mechanism is a **separate platform feature** (noted for a later decision); this doc keeps the dedicated attendance "Overtime eligibility" screen as-is, now keying on catalog grade codes.

## Permissions / API / Frontend

- Reuse HR's config-collection pattern. Permissions `hr.grade.read` / `hr.grade.manage` (mirror leave-types / custom-fields). If Cadre is included: `hr.cadre.read` / `hr.cadre.manage`.
- API: CRUD for grades (`/hrms/grades`), and the Position create/edit switches its grade field from a text input to a Grade picker. (Cadre analogous if included.)
- FE: a **Grades** screen under the HR SETTINGS sidebar group (DataGrid list + SidePanel editor, sortable by level, name filter), consistent with the other config collections. Position form: grade becomes a Select of grades; (optional) a cadre Select.

## What's left to the builder

- Field types follow existing HR models; `code` uniqueness constraint like `Position.code`.
- The Position form + `PositionOut`/`PositionIn` types change grade from string to grade id (+ resolve the grade code/name in the Out for display).
- Grade list ordering by `level` then `code`.
- Mirror an existing HR config collection (e.g. leave-types) for commands/queries/api/FE/tests shape.

## Decisions (confirmed 2026-12-25)

1. **Grade-only now; Cadre/job-family is a fast follow** (not built in this slice). `Position` gains the Grade FK only.
2. **Migration preserves existing `Position.grade` strings verbatim** as Grade codes — zero behaviour change; display names/levels can be tidied in the catalog afterward.

Design **approved** pending the implementation plan.
