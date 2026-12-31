# Finance Phase 0 + 1 — implementation plan

> REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Steps use `- [ ]`.

**Goal:** Build the finance prerequisites (shared party + item masters, a scheduled-jobs seam, an enriched payroll event) and the deterministic **ledger + posting engine** (chart of accounts, periods, journals, event→rule→balanced journal, DB-enforced integrity, trial balance + statements, `LedgerPosting` capability).

**Spec:** `docs/superpowers/specs/2026-12-31-accounts-finance-program-design.md`

## Global Constraints
- Core shared masters = plain **TENANT_APPS packages** like `core.org` (no manifest, always-on; permissions via kernel `core_permissions.py`). `accounting` is a **module** (manifest, capability).
- No cross-module FKs — reference parties/items/company/periods by **UUID**. Money = `Decimal` `NUMERIC(19,4)`.
- Posting-integrity DB rules are **tenant-schema migrations** (never SHARED), tested across ≥2 schemas.
- One posting service; number at posting (`numbering.next_number(…, key=…, gapless=True)` in the txn); SoD (creator ≠ approver) enforced in finance; idempotency key `(source_module, doc_type, doc_id, event, version)`.
- House style; commits no attribution lines; `uv run pytest -p no:cacheprovider`; FE `bunx vitest run --no-file-parallelism`.

## Review Focus
- Replay-posts-once: the same event redelivered / replayed from the exception queue posts exactly one journal. (Task 7)
- Unbalanced entry is rejected by the DB (deferred constraint trigger), not just app code. (Task 6)
- A posted journal line cannot be updated/deleted (trigger). (Task 6)
- Posting into a closed period / missing mandatory dimension / unknown control-account source is blocked with a clear error → exception queue. (Task 7)
- SoD: the voucher creator cannot approve/post their own; "no rule matches" never silently self-approves. (Task 8)

---
## Phase 0 — core services

### Task 1: `core.parties` (shared customer/supplier master)
**Files:** `easybiz/core/parties/{__init__,apps,models,service,api}.py` + `migrations/`; `config/settings.py` (TENANT_APPS); kernel `core_permissions.py` (party.read/manage); `tests/test_parties.py`.
- Model `Party` (id, code unique, name, is_customer, is_supplier, email, phone, address, tax_status, currency, created/updated); `PartyBankAccount` (party, title, bank, number, iban). Core identity only — finance fields live in receivables/payables later.
- service: create/update/list/get (code immutable); api under `core.party.read`/`core.party.manage`.
- [ ] TDD: create party (409 dup code), list/filter by role, bank account add; perms. Commit `feat(core): parties shared master`.

### Task 2: `core.items` (shared item master)
**Files:** `easybiz/core/items/{…}`; settings; core_permissions (item.read/manage); `tests/test_items.py`.
- Model `Item` (id, code unique, name, unit, hs_code, tax_category, sale_type, is_active).
- service + api (code immutable). [ ] TDD: create/dup/patch/list/perms. Commit `feat(core): items shared master`.

### Task 3: scheduled-jobs seam
**Files:** `easybiz/core/jobs/{__init__,apps,models,service,registry}.py` + `management/commands/run_scheduled_jobs.py` + migration; settings; `tests/test_scheduled_jobs.py`.
- `ScheduledJob` (id, job_type, schedule/next_run, last_run, status, payload); registry `register_job(job_type, fn)`; `process_due_jobs(now)` runs due jobs idempotently (mirror `run_dispatcher`/`run_notifications`: iterate active tenants via `schema_context`). `run_scheduled_jobs` poller command.
- [ ] TDD: a registered job fires when due, records last_run, doesn't double-fire; a failing job is recorded not fatal. Commit `feat(core): scheduled-jobs seam (polling)`.

### Task 4: enrich the payroll event
**Files:** `easybiz/modules/payroll/{commands,events?,manifest.json}.py`; `tests/test_payroll_events.py`.
- Change `payroll.run.completed` payload (commands.py ~578) to the dept-totals schema (spec p12): company_id, run_id, period, pay_date, currency, departments[{department_id, gross, employer_contributions}], deductions[{code, amount}], employer_liabilities[{code, amount}], net_pay, version. Add `payroll.run.reversed` (same run_id) + declare in manifest `publishes`.
- [ ] TDD: mark_paid publishes the enriched payload and it balances (Σgross+employer_contrib == Σdeductions+employer_liabilities+net_pay); a cancelled run publishes reversed. Commit `feat(payroll): enrich run.completed to dept totals + run.reversed`.

---
## Phase 1 — ledger & posting engine (`accounting` module)

### Task 5: module skeleton + contracts + data model
**Files:** `core/contracts.py` (+`LedgerPosting` 1.0.0; declare `TaxCalculator`/`CreditCheck`/`BudgetCheck`/`PaymentStatus`/`EInvoiceProvider` as stubs for later); `easybiz/modules/accounting/{__init__,apps,manifest,models,enums,errors}.py` + `migrations/0001_initial`; settings/.env module list; `tests/test_accounting_models.py`.
- Models (tenant, `acc_*`, UUID refs): `Company`, `Account` (code/parent/type/control_type/currency/required_dimensions), `Period` (fiscal_year/start/end/status), `JournalEntry` (company/number/date/period/status/source_ref/idempotency_key unique/reversal_of), `JournalLine` (entry/account/party/debit/credit/currency/rate/base_debit/base_credit/dimensions JSON + branch/dept/cost_center/project cols), `Balance` (account/period/dimensions/debit/credit), `PostingRule` (event/conditions/line_templates/effective_from/to), plus `ar_open_item`/`ap_open_item`/`ar_allocation`/`ap_allocation`, `ExceptionQueue` (event, payload, reason, status).
- manifest: provides `LedgerPosting`; permissions accounting.account.manage / .journal.create/.approve/.post / .period.close / .read; role accounting_admin.
- [ ] TDD: model creation + enums. Commit `feat(accounting): module skeleton + ledger data model + LedgerPosting contract`.

### Task 6: posting-integrity DB rules (tenant migration)
**Files:** `accounting/migrations/0002_posting_integrity.py` (RunSQL); `tests/test_posting_integrity.py`.
- `CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED` summing debit/credit per entry at commit → reject if ≠. Trigger blocking UPDATE/DELETE on lines whose entry.status='posted'.
- [ ] TDD (≥2 tenant schemas): inserting an unbalanced posted entry raises at commit; updating/deleting a posted line raises; a balanced draft is fine. Commit `feat(accounting): DB-enforced balance + immutable posted lines`.

### Task 7: posting engine + exception queue + LedgerPosting
**Files:** `accounting/{posting,queries,commands}.py` + `providers.py`; `tests/test_posting_engine.py`.
- `post(event, payload, *, actor_id)`: resolve PostingRule (event/company/date, branch conditions) → build lines from account mapping → check balance, period open, mandatory dimensions, control-account source, duplicate (idempotency key) → `next_number(gapless, key=)` + insert entry+lines in ONE txn. On any failure → `ExceptionQueue` row + return. `replay(exception_id)`. `LedgerPosting.post(...)` capability.
- [ ] TDD: a balanced rule posts once; re-posting same key is a no-op (replay-once); closed period / missing dim / unbalanced rule → exception queue (no partial write); replay after fixing the rule posts. Commit `feat(accounting): posting engine + exception queue + LedgerPosting capability`.

### Task 8: chart/periods/journals API + voucher lifecycle (SoD)
**Files:** `accounting/{types,api}.py`; `tests/test_accounting_api.py`.
- Chart CRUD (deactivate not delete; control accounts), periods (open/soft/hard close), manual journals draft→submit→approve→post→reverse with SoD (creator≠approver≠poster). Seed a starter chart template on module enable.
- [ ] TDD: chart create + deactivate; period close blocks posting; manual journal balanced-only; SoD blocks self-approve; reversal creates a mirror entry. Commit `feat(accounting): chart/periods/journals API + voucher lifecycle`.

### Task 9: payroll event → salary journal (end-to-end)
**Files:** `accounting/handlers.py` + manifest `events.subscribes`; seed a payroll posting rule; `tests/test_accounting_payroll_posting.py`.
- Subscribe to `payroll.run.completed` → `post(...)` the salary journal (salary expense by dept, taxes/EOBI payable, salaries payable) via a seeded rule; `payroll.run.reversed` → reverse.
- [ ] TDD: a mark_paid run posts a balanced salary journal once (idempotent on redelivery); reversed run reverses. Commit `feat(accounting): post the payroll salary journal from the run event`.

### Task 10: statements + xlsx export
**Files:** `accounting/reports.py` (register datasets: trial balance, GL, P&L, balance sheet reading `Balance`); reporting module: add an xlsx renderer; `tests/test_accounting_reports.py`.
- [ ] TDD: trial balance balances; P&L/BS from seeded postings; xlsx export produces a file. Commit `feat(accounting): trial balance + P&L + balance sheet + xlsx export`.

### Task 11: Frontend — parties, items, chart, journals, trial balance
**Files:** regen client; `routes/parties/*`, `routes/items/*`, `routes/accounting/{ChartOfAccounts,Journals,Periods,TrialBalance}.tsx` + admin hooks + tests; routes.tsx; menuToNav (ACCOUNTING + core masters groups); manifest menus.
- [ ] typecheck + vitest. Commit `feat(frontend): parties/items masters + accounting ledger screens`.

## Final
Full `pytest -k "parties or items or jobs or payroll or accounting"` + FE suite green; whole-branch review; fix Critical/Important; enable `accounting` on acme + seed chart + post a demo payroll journal; open PR (no merge unless asked). Then revisit the plan for Phase 2.
