# HR access fixes + configurable probation leave — Design

**Status:** proposed (2026-12-16) · **Module:** `easybiz/modules/hr` (+ a per-tenant migration)
**Origin:** three issues surfaced by the HR E2E suite (`e2e/`, PR #137).

## Intent / why

1. A plain employee cannot use **ESS self-service** (My leave / My profile) — the screens read
   config endpoints gated on `hr.employee.read`, which the ESS persona lacks. Self-service is meant
   to be permission-light.
2. A pure **HR admin/manager cannot open the Employees screen** — it depends on `core.org.read`
   (org-unit column) and `core.user.read` (linked-user dropdown), which the HR roles don't grant.
3. Leave is granted by **flat monthly accrual that ignores probation**. Real companies grant a
   small (or zero) allowance during probation and the full entitlement after — and the exact
   amounts and whether the post-probation grant is a lump or a monthly cap **vary company to
   company**, so this must be configurable, not hard-coded.

## Goals

- Every employee with a linked login gets a working My-HR experience out of the box.
- HR admins/managers can use the admin screens without hand-granting core permissions.
- Leave entitlement respects a **configurable** probation policy: a per-leave-type probation
  allowance, and a post-probation entitlement that is either a lump grant or monthly accrual.
- Applies to **existing** tenants (acme, …), not only freshly enabled ones.

## Non-goals / anti-goals

- No new bespoke permission system — reuse what exists; don't expose employee PII by over-granting.
- No real-time scheduler — "automatic" post-probation grant is a command run on a schedule.
- Not changing how `working_days` / approval / balances are computed, only *when/how much* is granted.
- No carryover/pro-rating rules beyond what LeaveType already models (`max_balance`, `carryover_cap`).

## Constraints

- House style; backend tests on real PostgreSQL; security-review the authz/role changes before the
  PR (these touch permissions and roles). Branch off main; no attribution lines in commits/PRs.
- The role seeder is idempotent and runs on enable; existing tenants need a data migration.

## Decisions (from the owner)

- **Probation model:** configurable per leave type. A `probation_allowance` (fixed days during
  probation, may be 0). The post-probation entitlement reuses the existing `accrual_period`:
  `annual` ⇒ a **lump** full grant on probation completion ("collective"); `monthly` ⇒ **per-month**
  accrual after probation (cap via `max_balance`); `none` ⇒ no auto grant.
- **Triggers — both hooks:** on hire, grant the probation allowance immediately; on probation end,
  grant the post-probation entitlement via a **scheduled command**.
- **ESS access:** introduce one dedicated **`hr.config.read`** permission for the non-sensitive
  config tables (leave types, calendars, custom-field definitions) and gate those reads on it. The
  PII leak only existed because those reads shared `hr.employee.read` with the employee **directory**;
  a separate config permission exposes no colleague data (the directory stays on `hr.employee.read`).
  Grant `hr.config.read` to all three HR roles, and auto-assign the ESS role on link so employees
  can both read config and act. (Chosen over permission-light so admins keep explicit, revocable
  control — the owner's preference.)
- **Probation allowance granularity:** **per leave type** (field on `LeaveType`), confirmed by
  industry practice — leave types are configured independently and probation applicability is set
  per type (statutory sick/maternity often available during probation; annual restricted). A single
  global setting would be too coarse.
- **Unpaid leave needs no balance:** the approval balance check applies only to **paid** leave types.
  **Unpaid** types (`paid = False`) are always requestable/approvable regardless of balance — so an
  employee with no balance can still take unpaid leave; paid types still require sufficient balance.

## Design

### Slice A — ESS access + core perms (authz; security-reviewed)

1. **New `hr.config.read` permission** (declared in the manifest). Re-gate `GET /hr/leave-types`,
   `GET /hr/calendars` (+ its holidays sub-read), and `GET /hr/custom-fields` from
   `perm("hr.employee.read")` to `perm("hr.config.read")`. These return non-sensitive *definitions*;
   the employee directory and records stay on `hr.employee.read`. Writes keep
   `hr.settings.manage` / `hr.customfield.manage`.
2. **Grant `hr.config.read` to all three HR roles** (`hr_admin`, `hr_manager`, `hr_employee`) so
   admins/managers keep config access and employees gain it.
3. **Auto-assign the ESS role on link.** When an employee's `user_id` is set — on create and on a
   later link/update — assign the linked user the `hr_employee` role (idempotent). It now carries
   `hr.leave.request` + `hr.config.read`, which is exactly what ESS needs. Admins can remove/change
   it per user afterwards.
4. **Core reads for HR admin/manager.** Add `core.org.read` and `core.user.read` to the `hr_admin`
   and `hr_manager` roles in the manifest.
5. **Migration for existing tenants.** A per-tenant HR migration adds the new `RolePermission` rows
   (`hr.config.read` on the three roles; `core.org.read`/`core.user.read` on admin+manager) to
   already-enabled tenants, so acme/e2eqa/etc. pick them up without a re-enable.

### Slice B — configurable probation leave (backend + leave-type UI)

1. **Config.** Add `probation_allowance: Decimal(7,2) default 0` to `LeaveType` (migration +
   DTO/Schema + the Leave types admin form + orval regen). Post-probation behavior is read from the
   existing `accrual_period` / `accrual_rate` / `max_balance`.
2. **On hire** (in `create_employee`, or its `hr.employee.hired` handler): for each active leave
   type, if the employee is on probation (`probation_end` set and in the future) grant
   `probation_allowance`; otherwise grant the post-probation entitlement immediately. Idempotent via
   an `AccrualGrant` marker (`period_key = "probation:{year}"`).
3. **On probation completion:** a management command `grant_probation_entitlements` (run daily via
   the deploy's scheduler) finds employees whose `probation_end` has passed and who have not yet
   received the completion grant, and for each leave type grants the post-probation entitlement —
   lump (`annual`) tops the balance to the full `accrual_rate`; `monthly` types simply become
   eligible for normal accrual. Idempotent via `period_key = "probation_complete:{year}"`.
4. **Accrual respects probation:** `run_accrual` skips employees still on probation (so `monthly`
   types don't accrue past the allowance during probation); after probation they're included.
5. **Unpaid leave bypasses the balance check.** The approve-time balance requirement applies only to
   **paid** leave types. For `paid = False` types the request/approval succeeds regardless of balance
   (no balance is tracked for them). So an employee with no accrued balance can still take unpaid
   leave; paid types still require sufficient balance. Probation grants only apply to paid types.
6. **Settings:** the existing `hr.probation_period_days` keeps setting the default `probation_end`.
   `probation_allowance` per leave type is the per-company configuration.

## What's left to the builder

- Exact year handling when probation spans a year boundary (grant in the completion year).
- Whether to add a lazy top-up on `GET /me` balances as a safety net if the command isn't scheduled
  (proposed out of scope for v1; the command is the mechanism).
- Frontend: add the `probation_allowance` field to the Leave types form; surface nothing new for
  ESS beyond it now working.

## Delivery

Two PRs, each shippable and independently reviewable:
- **PR 1 (Slice A):** authz + role changes + migration. **Security review before the PR.**
- **PR 2 (Slice B):** probation leave model, hooks, command, accrual change, leave-type UI + regen.
