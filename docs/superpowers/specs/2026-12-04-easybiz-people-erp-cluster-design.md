# easybiz people & ERP cluster — design (v1)

Dec 4, 2026 · @Imran · grilled design

Organisational structure and people processes: **org** (core), **hr**, **payroll**, **assets**. Reuses `timesheets` (attendance), `scheduling` (rosters, maintenance), and `finance`/`payments` (money). Glossaries in each module dir (`org` under `easybiz/core/org/`).

## 1. org (core service)

Single source of **Facility → Department → Unit**. Hierarchical-capable, flat in v1. Referenced by clinical, scheduling, hr, reporting — so no business module owns Departments.

## 2. hr

- **Employee**: the one record a clinician/nurse/admin *is* — optional User link, Department (`org`), designation, **employment type** (payroll / non-payroll / external-visiting), and clinical attributes (specialty/license) for clinicians. Dissolved `practitioner` folds in here.
- v1: employee records + **credentialing** (license + expiry alerts) + **rosters** (via `scheduling`). Attendance = existing **`timesheets`**. Performance deferred.

## 3. payroll

Separate module. Consumes `hr` + `timesheets`, computes **payslips** (pay components, gross/net) in a **pay run**, and **posts to `finance` (AP)**; disbursement via `payments`. No ledger of its own.

## 4. assets

Fixed-asset & biomedical-equipment **register** (distinct from `inventory` stock). **Depreciation → `finance`**; **preventive maintenance → `scheduling`** (Asset = Resource with maintenance bookings).

## 5. Dependencies

`org` is core (always present). `hr` references `org` + `timesheets` + `scheduling`. `payroll` requires `hr` + `timesheets` + `finance`. `assets` references `finance` + `scheduling`. Removing any never breaks the generics.

## 6. Out of scope for v1

Performance management, recruitment/onboarding, leave-management depth, multi-facility org, asset leasing, complex payroll statutory rules per province (configurable later).
