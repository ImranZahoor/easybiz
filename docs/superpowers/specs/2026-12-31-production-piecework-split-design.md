# Split piecework into `production` (facts) + `piecework` (pay) — design

## Intent
`piecework` today conflates two domains: **production facts** (what was made, rejected, hours, lines)
and **pay derivation** (rates, piece pay). Separate them so a real production/MES module can own the
facts and grow, while `piecework` becomes a thin pay layer. Dependency chain (acyclic):

```
payroll  ──▶ PieceworkProvider ──▶ piecework ──▶ ProductionProvider ──▶ production
                                        └──▶ EmployeeProvider ──▶ hr
```

Payroll is untouched — it only ever sees `PieceworkProvider`.

## Decisions taken (owner, this session)
- **Split now** into `production` + `piecework`; `production` becomes a (new) dependency of `piecework`.
- **Teams → org units.** No piecework/production roster. A line **is** an org-tree unit; team output is
  attributed to an `org_unit_id`; membership comes from `EmployeeProvider.list_active(date, org_unit_id)`;
  the split rule (equal/hours-weighted) is piecework pay config keyed by org_unit. Drop `Team`/`TeamMember`.

## The boundary

### `production` module (new, optional) — the facts
Owns, and provides data-entry screens + the ingest seam for:
- **Operation** (task identity): `code` (unique), `name`, `unit`, `pieces_per_unit`, `is_active`.
  One row per code — identity only, **no rate** (rate moves to piecework).
- **ProductionEntry**: employee × operation × qty × work_date (idempotent `source_key`).
- **TeamProduction**: **`org_unit_id`** × operation × qty × work_date (was `team` FK → now org_unit_id).
- **Rejection**: employee × operation × qty × work_date × reason.
- **WorkedHours**: employee × date × regular/overtime/idle hours.
- Extension point `production.ingest_adaptors` (moved from `piecework.ingest_adaptors`).
- Permissions `production.operation.manage` / `production.read` / `production.manage` (renamed from `piecework.*`).
- **Provides `ProductionProvider`** (new contract):
  - `accepted_production(employee_id, start, end) -> list[ProducedLine]` — net of this worker's rejections.
  - `team_production(org_unit_id, start, end) -> list[ProducedLine]` — a line's collective output.
  - `worked_hours / overtime_hours / idle_hours(employee_id, start, end) -> Decimal`.
  - `ProducedLine` = frozen dataclass `(operation_code: str, work_date: date, quantity: Decimal)`; values
    are **net of rejections** so piecework never re-does QC netting. Rejections stay internal to production.

### `piecework` module — the pay
- **Rate**: `operation_code` × `rate` × `effective_from` (effective-dated; replaces the rate columns that
  were on the old `Operation`). `code` immutable; a new rate-as-of-date is a new row.
- **LineSplit** (pay config): `org_unit_id` × `allocation_method` (`equal`/`hours_weighted`). Optional —
  default equal when a line has no row.
- **Derivation** (queries): `piece_pay(employee, start, end)` = Σ `accepted_production` lines × rate-at-
  work_date (own) **+** the worker's share of their **single line** (`EmployeeProvider.get(emp).org_unit_id`,
  one unit — confirmed one-line-per-worker) of `team_production(org_unit_id)` valued at rate. `member_share`
  resolves members via `EmployeeProvider.list_active(period_end, org_unit_id)` and hours via
  `ProductionProvider`/attendance (same order as make-up). Clamp ≥ 0. A worker with no `org_unit_id` has
  no team share (own production only).
- **Provides `PieceworkProvider`** (UNCHANGED signature: `piece_pay/worked_hours/overtime_hours/idle_hours`).
  worked/overtime/idle pass through from `ProductionProvider` (attendance still wins when present, in the
  payroll engine — unchanged there).
- **Consumes** `ProductionProvider` (required) + `EmployeeProvider` (for membership) + optional `WorkedTimeProvider`.
- Screens: **Rates** catalog + **Line split rules**. (All the data-entry screens move to production.)

### payroll — unchanged
Still consumes `PieceworkProvider` only. make-up/OT/idle formula components and `EXCLUDED_FROM_ENTITLEMENT`
unchanged. No engine edit.

## Migration strategy — clean rebuild (owner: all data is throwaway dev/test)
No data preservation (only `acme` test data exists). So **no cross-app table moves, no data migrations**:
- `production` ships a fresh `0001_initial` creating `production_operation` / `production_entry` /
  `production_team_production` / `production_rejection` / `production_worked_hours` — correct names.
- `piecework` ships migrations that **delete** the moved models (DeleteModel → drops the old
  `piecework_operation/entry/rejection/worked_hours/team*` tables on enabled tenants) and **create**
  the two new pay tables `piecework_rate` + `piecework_linesplit`.
- The builder-check's per-tenant-gating / state-op / permission-orphan blockers all **dissolve** under a
  clean rebuild: new module gets its own migrations run when enabled; permissions are re-seeded fresh.
- **Upgrade step (dev):** enable `production` on `acme` (`tenant_module acme enable production`), run
  `migrate_schemas --tenant`, re-run the acme demo setup. Payroll's make-up/OT/idle components are unchanged.

## FE
- Move Operations (→ now "Operations/Tasks" without rate), Production, Worked hours, Rejections, Team
  production screens to a `production/*` route group + nav section.
- `piecework/*` keeps **Rates** (the effective-dated rate catalog) + **Line split rules**.
- Team production screen: team field becomes an **org-unit picker** (from HR), not a team dropdown.
- Regenerate the client for the new `production` + changed `piecework` APIs.

## Non-goals (this slice)
Full MES (routing, bundles, WIP, device capture) — `production` is the seam, not the mill. Multi-unit
pay conversion, team rejections — unchanged/deferred. Backfilling org units onto historical demo team rows.

## Risks / review focus
- Moving models between apps while preserving tenant tables (state vs SQL ops) — easy to drop data if the
  `SeparateDatabaseAndState` split is wrong. Test on a cloned tenant.
- `ProductionProvider` granularity: per-(operation, work_date) lines so piecework values at the right
  effective rate — confirm the contract returns enough.
- Membership via `list_active(date, org_unit_id)`: which date in a period (period end), and part-period
  members under hours-weighted.
- `piece_pay` still correct for a worker with own + team(org-unit) output; team-only still paid.
- Permission rename `piecework.* → production.*`: existing roles/grants on acme must be re-seeded.
