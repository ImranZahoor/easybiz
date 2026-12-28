# Employee new/edit form UX — design

## Intent & why
The employee **new** and **edit** forms are each one long flat SidePanel cramming unrelated groups (identity, job, account, custom) into a single scroll — hard to scan, easy to get lost in. The detail page's Profile tab already reads as cards (Identity, Contact, Emergency, Bank, Custom), but a single top **Edit** opens the one monolithic "Edit employee" panel that edits all of them plus the job fields at once.

Restructure so each context gets the pattern that fits it (decision made with the user):
- **New employee → a stepped wizard** (Back/Next through grouped steps).
- **Edit employee → per-section editing** — each read card on the detail page gets its own **Edit** opening a focused panel of just that section's fields. Retires the monolithic panel.

## Goals
- New: a 3-step guided create — **Identity → Job & placement → Account & custom** — with per-step validation and a progress indicator; **Create** only on the last step.
- Edit: every section is independently editable from its card; a save touches only that section's fields.
- No backend/API changes — same `create_employee`/`update_employee` endpoints and fields.

## Non-goals / anti-goals
- Not expanding what **new** collects — it stays the current essential subset (emp no, name, email, designation, department, manager, hire, probation, linked user, custom). Contact / emergency / bank / extended identity are still added later via edit.
- No change to the detail page's other tabs (Employment/contracts/history, Education, Documents, Checklists, Leave, Cases) or their existing per-record Edit buttons.
- No field-level autosave; each section panel still has explicit Save/Cancel.

## Constraints / conventions
- Create/edit forms are right **SidePanel**s (house convention). The new-employee wizard stays a SidePanel with steps inside — the form is modest (3 steps, ~12 fields) and every other create in the app is a panel, so the "New employee" button keeps opening a panel rather than navigating to a full page. (My call; flagged for override.)
- Reuses existing `@easybiz/ui` primitives: `SidePanel`, `DialogFooter`, `Field`, `Card`, `DetailList`, and the existing **`Stepper`** (display-only — renders the step indicator; Back/Next state lives in the component). No new primitive needed.

## Section grouping
| Group | Fields |
|---|---|
| **Identity** | employee no, first/last/middle/preferred name, DOB, gender, nationality |
| **Job & placement** | designation, department, manager, hire date, probation ends |
| **Account & access** | linked user account |
| **Contact** | work/personal email, phones, address |
| **Emergency contact** | name, phone, relationship |
| **Bank and other** | bank reference |
| **Custom fields** | the tenant's custom field defs |

**New wizard** uses only the first three groups (+ email on Identity), matching today's create scope:
- Step 1 **Identity** — emp no, first, last, work email. Required to advance: emp no, first, last.
- Step 2 **Job & placement** — designation, department, manager, hire date, probation. Required: hire date.
- Step 3 **Account & custom** — linked user + custom fields. **Create** here. (Custom-field *required* enforcement is unchanged from today's create — neither the current form nor the backend blocks a missing required custom field; out of scope for this slice.)

**Edit** is per-section, split across the two tabs the fields already live on (verified against the code):
- **Profile tab** — the existing read cards (Identity, Contact, Emergency, Bank, Custom) each get their own **Edit**, plus a new **Account & access** card. The single top "Edit" that opened the monolithic panel is removed.
- **Employment tab** — the existing summary card's **Edit** (currently the second entry point into the monolithic panel) becomes the scoped **Job & placement** edit: designation, department, manager, **hire date**, probation ends.

Both entry points into the monolithic "Edit employee" panel (Profile top Edit and Employment summary Edit) are rewired; the monolithic panel is deleted.

**Hire date is now editable** (product decision) in the Job & placement section, alongside `probation_end` so an admin can adjust both together. Downstream note: tenure and future leave accrual derive from `hire_date` live, so they self-correct; already-granted accrual is not retroactively recomputed, and `probation_end` is not auto-shifted (hence it sits in the same section to edit by hand). Acceptable for this slice.

## Approaches considered
- **A — New=steps, Edit=per-section (chosen).** Each context gets the right pattern; least wasted motion for the common edit-one-thing case; reuses the existing read cards.
- **B — Tabs inside one form for both.** One implementation, but tabs let a user Save from step 1 without visiting a required later tab, and for edit they still must open the big panel.
- **C — Wizard for both.** Consistent, but editing one field means stepping through the wizard. Rejected for edit.

## Behaviour details
- **Wizard state**: a step index; Next validates the current step's required fields (same inline-error style as today) before advancing; Back never validates; Create submits the whole accumulated form via `create_employee` unchanged. Closing mid-wizard discards (same as closing the panel today).
- **Per-section edit**: a single `editSection` discriminated-union state (`'identity' | 'job' | 'account' | 'contact' | 'emergency' | 'bank' | 'custom' | null`); the panel renders that section's fields seeded from the employee; Save sends a PATCH with only those fields; the existing `update_employee` already ignores absent fields, so a section save is naturally scoped. The code/duplicate and org-unit-department validations already in `update_employee` still apply.
- The read-only **summary header** (Designation · Department · Manager · Hire · Status) stays as-is.

## Field-list additions (bundled into this slice)
Three address/identity fields gain controlled option lists. All are **frontend-static** for now — no model change (`gender`/`city`/`region` stay the existing CharFields storing the chosen string), no DB, no API. Structured as plain data so they can later move to a **tenant-country-aware seeded source** (the deferred evolution the user called out); not wired into the DB `seed_defaults()` pattern, which is for tenant-editable config.

- **Gender** (Identity section) — a fixed `Select`: Male / Female / Other / Prefer not to say. Stored as the string value.
- **Region** (Contact section) — a `Select` of Pakistan provinces/territories: Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Gilgit-Baltistan, Azad Jammu & Kashmir, Islamabad Capital Territory.
- **City** (Contact section) — a `Select` **filtered by the selected region** (a `citiesByRegion` map seeded with the major cities of each province); the City control sits **after** Region and is disabled until a region is chosen. Changing the region clears a city that no longer belongs.
- Data lives in one FE module (e.g. `routes/hrms/geoData.ts` or a shared `@easybiz/ui`/app constants file): `PK_REGIONS: string[]` + `PK_CITIES_BY_REGION: Record<string, string[]>`. Pakistan-only now; a later slice generalizes to country-keyed data by tenant.
- Backward-compat: an employee whose stored `region`/`city`/`gender` isn't in the list (free-text legacy value) still renders — the Select keeps the current value as a shown option so edits don't silently drop it.

## Review focus (inputs no happy-path test covers)
1. Wizard Next with a required field blank → blocked with an inline error, stays on the step. Back from step 2→1 preserves step-1 entries.
2. New employee with only the required fields (no manager, no department, no custom) → still creates.
3. Per-section save sends **only** that section's fields (e.g. editing Contact must not blank Job fields) — PATCH body contains the section keys only.
4. Editing the Job section on an employee whose department node was re-typed off `department`: re-sending the current node must still save (the backend fix already covers this; the section panel must send the current value, not force a re-pick).
5. Clearing the hire date in the Job edit section blocks Save (the column is non-null — a cleared date would 500).
6. City is disabled until a region is picked; selecting a region then a city saves both; changing the region clears an incompatible city. An employee with a legacy free-text region/city/gender still displays it (current value kept as a Select option).

## Left to the builder
- Exact card order on the Profile tab; icon/affordance for each card's Edit (match the existing section Edit buttons).
- Internal shape of the wizard step state and the `editSection` union — any clean typing is fine.
