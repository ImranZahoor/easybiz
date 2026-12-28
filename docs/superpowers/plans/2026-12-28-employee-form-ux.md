# Employee form UX — implementation plan

**Goal:** New employee = 3-step wizard; edit = per-section cards; add gender/region/city option lists (FE-static, Pakistan), region→city cascade.

**Spec:** `docs/superpowers/specs/2026-12-28-employee-form-ux-design.md`

**Stack:** React/TS, `@easybiz/ui` (`SidePanel`, `DialogFooter`, `Field`, `Card`, `Select`, `Stepper`, `DateField`). No backend/API/model changes — same `useCreateEmployee`/`useUpdateEmployee`; section PATCHes are naturally scoped by `update_employee` (ignores absent keys).

## Global constraints
- FE-static reference data, Pakistan-only, structured for a future tenant-country-aware source. Not wired into DB `seed_defaults()`.
- Legacy free-text `gender`/`region`/`city` values must still render (kept as a current Select option).
- `Stepper` is display-only; Back/Next state lives in the component.

## Review focus
- Wizard Next with a required field blank → blocked + inline error, stays on step; Back preserves prior step. → Task 2.
- Create with only required fields (no dept/manager/custom) still works. → Task 2.
- Section save PATCHes only that section's keys (editing Contact doesn't blank Job). → Task 3/4.
- Job edit re-sending the current (possibly re-typed) department node saves. → Task 4.
- City disabled until region chosen; changing region clears an incompatible city; legacy value still shows. → Task 1/3.

---

### Task 1 — Static geo + gender data (`routes/hrms/geoData.ts` + test)
- Export `GENDERS: string[]` (Male, Female, Other, Prefer not to say), `PK_REGIONS: string[]` (Punjab, Sindh, Khyber Pakhtunkhwa, Balochistan, Gilgit-Baltistan, Azad Jammu & Kashmir, Islamabad Capital Territory), `PK_CITIES_BY_REGION: Record<string,string[]>` (major cities per region).
- Helpers: `citiesForRegion(region: string): string[]` (unknown/empty → `[]`); `withCurrent(options: string[], current: string): {value,label}[]` → maps to options and prepends `current` if non-empty and not already present (legacy-value continuity).
- Test `geoData.test.ts`: every PK_REGIONS key exists in PK_CITIES_BY_REGION; `citiesForRegion('Sindh')` includes 'Karachi'; `citiesForRegion('Nowhere')` === []; `withCurrent(['Male'],'Xyz')` includes 'Xyz'.

### Task 2 — New employee wizard (`Employees.tsx` + `Employees.test.tsx`)
- Replace the single add SidePanel body with a 3-step wizard: add `step` state (`'identity'|'job'|'account'`), render `<Stepper steps=… activeKey=step />` + only the active step's fields.
  - Identity: employee no, first name, last name, work email.
  - Job & placement: designation, department, manager, hire date, probation.
  - Account & custom: linked user + custom fields.
- Footer: `Back` (hidden on step 1) + `Next` (steps 1-2) / `Save` (step 3). `Next` disabled until the step's required fields pass: step identity → emp no + first + last; step job → hire date; step account → required custom fields. Submission unchanged (`handleAddEmployee`). Reset `step` to 'identity' in `openAddPanel`.
- Keep the 409 inline-error behavior (emp no / linked user).
- Tests: Next blocked on step 1 with blank name, enabled when filled; advancing to step 2 then Back preserves emp no; full flow creates with minimal fields (emp no/name/hire date) via the stepped panel.

### Task 3 — Per-section edit: Profile tab (`EmployeeDetail.tsx` + test)
- Add `editSection` state: `'identity'|'contact'|'emergency'|'bank'|'account'|'custom'|'job'|null`. `openSection(s)` seeds `editForm` from the employee (reuse the existing seed) and sets the section; one SidePanel renders the active section's Field block; `handleSaveProfile` builds the PATCH from only that section's keys (a `SECTION_KEYS` map).
- Each Profile-tab `Card` (Identity, Contact, Emergency, Bank, Custom) gets an **Edit** button → `openSection(...)`. Add a new **Account & access** card (linked user) with Edit. Remove the single top "Edit".
- Identity section: Gender becomes `<Select options={withCurrent(GENDERS, editForm.gender)} …>`.
- Contact section: Region = `<Select options={withCurrent(PK_REGIONS, editForm.region)}>`; City = `<Select options={withCurrent(citiesForRegion(editForm.region), editForm.city)} disabled={!editForm.region}>`; changing region clears city if not in the new region's list.
- Tests: Identity Edit shows a Gender select (not a text input) and saves only identity keys; Contact Edit — City disabled until Region picked, picking Sindh offers Karachi, save sends region+city; a legacy gender value still appears.

### Task 4 — Per-section edit: Job & placement + retire monolith (`EmployeeDetail.tsx` + test)
- Add `hire_date` to `ProfileEditForm` + its seed + `EMPTY_PROFILE_FORM`.
- The Employment-tab summary card's **Edit** → `openSection('job')`. Job section fields: designation, department, manager, hire date, probation ends. Save sends only job keys (position_id, org_unit_id, manager_id, hire_date, probation_end).
- Delete the monolithic `editOpen` SidePanel, `openEditProfile`, `canSubmitProfile`, and both old entry points once replaced.
- Tests: Job Edit renders a Hire date field and saves `hire_date`; saving Job does not include contact keys; re-sending the current department node (value present) still submits.
