# Payroll Program — Overview & Build Sequence

**Status:** Planning record (decisions settled). Per-subsystem design docs are written and approved individually, in build order, before any implementation.

**Date:** 2026-12-19

## Intent

Build Payroll (F2) and its module family on the existing platform (Django + django-tenants, one PostgreSQL schema per tenant, module manifests, outbox events, capability interfaces, cross-module refs by UUID only). The authoritative feature design is the user's **"Payroll module design"** (21 pp, Imran, 2026-12-17; source PDF held by the user). This document records the agreed scope, the binding decisions taken during brainstorming, and the order of work — it does not restate the payroll design.

## Scope — full feature set (nothing cut)

The entire payroll design is in scope: `payroll` (components, structures, pay groups, runs, loans/advances, settlements, payslips), plus the optional modules `attendance` (shifts/rosters/devices), `piecework`, `contractors`, `benefits` (PF, gratuity, bonus, insurance), and a **country-agnostic statutory engine** (replacing the design's "Pakistan pack" framing — see decisions). Finance/accounting is **integration-only** for now (event + journal export; no accounting module built here).

## Binding decisions

1. **Country-agnostic tax/statutory engine.** Slab tables, rates, ceilings, caps, tax-year boundaries, and contribution schemes are admin-configurable, effective-dated rule data supporting any country. **Pakistan ships as seed data**, not special code. Income-tax **calculation method** is one of a few selectable, pluggable methods in v1 — PK cumulative-averaging (required), flat/simple withholding, annualized — a country config picks one; exotic methods are added as plugins later.
2. **Dependencies built first, in this order, before Payroll:**
   1. **Numbering** — shared core service. Configurable per-document-type sequences (prefix/padding, per-year/period reset), fast non-gapless default, **opt-in strictly-gapless** mode for legal documents (payslips, invoices, bank files).
   2. **HR Employee extension** — add CNIC, approved bank accounts, worker type, work location→province, contractor link; emit `hr.employee.payment_details_changed` and `hr.leave.cancelled`. (Today `hr.Employee` has only `nationality` + opaque `bank_ref`; `hire/updated/terminated/leave.approved` and `timesheets.entry.approved` already exist.)
   3. **Workflow/approval engine** — the single ERP-wide approval subsystem (existing timesheets/leave approvals migrate onto it over time). v1 has full conditional routing: sequential + parallel steps, routing by amount/department/grade, approvers by role/org-manager/specific-user, delegate, return-for-changes, separation-of-duties (maker ≠ checker); integrates with notifications (F9) for approval requests.
3. **Statutory correctness is owned by a human adviser.** An adviser verifies every statutory value against official notifications; an accountant signs the golden payslips per tax year. The build wires the rules exactly as configured — it does not assert legal values.
4. **Finance coupling is deferred to event-only.** Payroll emits `payroll.run.completed` (+ `payroll.run.reversed`) with department/deduction totals and offers a journal-summary export; no `accounting`/`payables`/`treasury` dependency in this program. Party/payables land only if/when contractors + finance are built.

## Reconciliation with the current codebase

- **Reuse:** document storage (F10 Files), notifications (F9), and the per-tenant polling-worker pattern (`run_dispatcher`/`run_notifications`) as the model for the pay-run batch worker.
- **Build new (now generic/shared per decision 2):** numbering, workflow/approval engine.
- **Defer:** accounting/payables/party (Finance module not built).

## Build order (each a gated design doc → plan → implementation)

| # | Subsystem | Design doc |
|---|-----------|------------|
| 1 | Numbering (shared) | `…/specs/<date>-numbering-service-design.md` (next) |
| 2 | HR Employee extension + events | to follow |
| 3 | Workflow/approval engine (shared) | to follow |
| 4 | Payroll — repo-native spec adapting the user's design, phased 0→7 | to follow |

Payroll's own phases (from the design, all in scope): 0 Foundations · 1 Engine (prove with golden payslips before screens) · 2 Monthly payroll · 3 Compliance (multi-country tax) · 4 Attendance · 5 Piecework + contractors · 6 Benefits + scale · 7 wider coverage. Attendance/piecework move ahead of benefits if the first customer is a garment/factory.

## Engineering rules (enforce from the first commit)

Money is `Decimal` `NUMERIC(19,4)`, never float; rounding is a visible configured line. Finalised payslips are immutable (DB trigger). One regular payslip per employee per period (unique constraint). Each input carries a unique source key (a replayed event counts once). Store the rule version on every payslip line; never recompute an old payslip for display. Salary fields encrypted, separately permissioned, logged on read; keep salaries out of events, logs, and error messages. Golden payslips per rule-year as automated tests. Tenant-schema tables, module prefix, cross-module references by UUID only. Follow the ERP agent conventions; security-review every slice touching salary/secrets/auth before its PR.
