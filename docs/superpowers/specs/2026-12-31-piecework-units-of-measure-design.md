# Piecework — units of measure — design

## Intent
Let an operation's rate be **per a named unit** — piece, dozen, bundle — instead of implicitly per
piece, and record a pieces-per-unit conversion so output can be reported in normalized pieces across
operations that count differently.

## Decision / calls (flagged for review)
- An `Operation` gains `unit` (free label, default `"piece"`) and `pieces_per_unit` (Decimal ≥ 1,
  default 1). **Production is logged in the operation's own unit** and pay stays `quantity × rate` —
  a per-dozen rate × a quantity of dozens is already correct, so there is **no cross-unit division in
  the pay path** (logging in the rate's unit avoids an error-prone conversion). `pieces_per_unit` is
  for reporting only: normalized pieces = `quantity × pieces_per_unit`.
- Existing operations default to `unit="piece", pieces_per_unit=1` → pay and behaviour unchanged.
- `unit`/`pieces_per_unit` are editable on an operation version (not immutable like `code`); a later
  rate version can carry a different unit if the factory changes how it counts.

## Non-goals
- Cross-unit pay conversion (log in the rate's unit). Unit *catalogs*/validation (free label is enough).
  A normalized-pieces report screen (the field is exposed; a dedicated report is a follow-up).

## What gets built (piecework)
- **Model**: add `unit`, `pieces_per_unit` to `Operation`; migration `0005` (defaults keep existing rows piece/1).
- **Queries**: `total_pieces(employee_id, start, end)` = Σ produced `quantity × pieces_per_unit` at the
  operation effective on each work_date (reporting helper; reuses the version batch). No change to `piece_pay`.
- **API/types**: `OperationIn`/`OperationOut`/`OperationPatch` gain `unit` + `pieces_per_unit`.
- **FE**: the Operations form gains a Unit field and a Pieces-per-unit field; the list shows the unit.

## Tests
- A dozen operation (rate 60, unit "dozen", pieces_per_unit 12): produce 5 → `piece_pay` 300 (rate×qty
  unchanged); `total_pieces` 60.
- Default operation stays `piece`/1; pay identical to before.
- API round-trips `unit`/`pieces_per_unit`; patch edits them.
