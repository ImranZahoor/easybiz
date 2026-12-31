# Production/piecework split — polish — design (small change)

Two rough edges from the split PR (#208).

## A. Real org-unit picker (FE only)
The Team-production (production) and Line-splits (piecework) screens take a raw `org_unit_id` text
field. Org units are a core entity (`core.org`, exposed via `ListOrgUnits` → a tree). Replace the text
inputs with a **Select** populated from `useEasybizCoreApiCoreRoutesListOrgUnits()` + `flattenTree`
(from `routes/org/orgAdmin`), showing the unit name; resolve id→name in the list columns too. No backend
change. (This is why "line = org unit" works — the org tree already exists in core; only the pickers were stubs.)

## B. Team-output rejections (production BE + FE)
Team production has no QC netting (individual rejections exist; team ones were deferred). Add:
- **`TeamRejection`** model in production: `org_unit_id`, `operation_code`, `quantity`, `work_date`,
  `reason`, `source_key` (unique). `db_table = production_team_rejection`. Migration.
- `commands.log_team_rejection` / `delete_team_rejection` (idempotent, mirror rejections).
- `queries.team_production` nets team rejections: `_net_lines(team_rows, team_rejection_rows)` per
  (operation_code, work_date). **Piecework needs no change** — it already values whatever net lines the
  ProductionProvider returns, so a team reject lowers the whole line's pool (and each member's share).
- API: `GET/POST/DELETE /production/team-rejections`. FE: a **Team rejections** screen under PRODUCTION
  (org-unit picker + operation + qty + reason), mirroring Rejections.

## Tests
- Picker: TeamProduction/LineSplits submit the selected `org_unit_id`; the list resolves the name.
- Team reject: `team_production` nets it; a member's `piece_pay` team share drops accordingly end-to-end.
- API idempotency/permissions/404 for team-rejections.

## Non-goals
Rejecting a *specific member's* contribution to team output (team rejections are line-level). Multi-line.
