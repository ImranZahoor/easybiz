# Accounts & Finance — program design

Source: owner's "Accounts and Finance module design" (16pg, Dec 2026). This doc is the **complete program
design** (all sub-modules, Pakistan + IFRS additions, AI automations, offline POS). **Build scope now =
Phase 0 (core services) + Phase 1 (ledger & posting engine) only**; everything else is designed here and
built in later phases. Nothing is half-built: a later-phase section is a committed design, not code.

## The five rules (binding, from the spec)
1. **One ledger.** Every financial number traces to a journal line + its source document.
2. **Posted means permanent.** Corrections are reversals, never edits/deletes.
3. **Rules are data.** Accounts, taxes, approvals, statement layouts are configured, not coded.
4. **Generic core, local packs.** Pakistan tax lives in `l10n_pk`; another country is another pack.
5. **One engine for every size.** Small companies hide features; they don't run different code.

Follows the existing platform: Django, one Postgres schema per tenant, module manifests, capability
contracts, outbox events, **no cross-module foreign keys** (reference other modules by UUID only).

## Architecture fit
`accounting` is a **required** finance module; the rest are optional modules with `requires`/`consumes`
edges, exactly like `payroll→hr` / `piecework→production`. Business modules **never write ledger lines** —
they publish events (through the outbox) or call capabilities; finance turns facts into balanced journals.

### Module map
| Module | requires | optional/consumes | provides | who |
|---|---|---|---|---|
| `accounting` | core | — | `LedgerPosting` | everyone |
| `tax` | accounting | `l10n_pk` | `TaxCalculator`, `EInvoiceProvider` | anyone charging/withholding tax |
| `l10n_pk` | tax | — | PK rule pack | PK tenants |
| `receivables` | accounting, tax | sales | `CreditCheck` | selling on credit |
| `payables` | accounting, tax | purchasing, stock | — | buying on credit |
| `treasury` | accounting | receivables, payables | `PaymentStatus` (shared) | anyone with a bank account |
| `pos` | accounting, tax, treasury | stock, receivables | — | retail/counter |
| `assets` | accounting | payables | — | equipment/vehicle owners |
| `budgeting` | accounting | hr, purchasing | `BudgetCheck` | medium/large |
| `costing` | accounting | stock, production, hr | — | manufacturers/projects |
| `consolidation` | accounting | — | — | groups (multi-company) |

### Capability contracts (finance provides)
`LedgerPosting.post(...)` → posts a balanced journal, returns its number. `TaxCalculator.tax_lines(company,
party_status, item_code, place, date, amount)` → tax lines + accounts. `CreditCheck(party, amount)` →
allow/warn/block. `BudgetCheck(account, dims, amount)` → available amount. `PaymentStatus(doc)` →
paid/part/open. `EInvoiceProvider` → validate/submit an invoice to FBR via a licensed integrator.

### Events finance consumes (from the outbox; at-least-once → idempotent)
`payroll.run.completed` (HRMS — dept totals; **HRMS must start publishing this**), `hr.employee.terminated`,
`sales.delivery.confirmed`, `purchase.goods.received`, `stock.movement.valued`, `production.order.completed`,
`pos.sale.completed`. Finance publishes `finance.invoice.posted`, `finance.payment.posted`,
`finance.period.closed`, `finance.posting.failed`.

## Prerequisites — Phase 0 (BUILD NOW)
| Need | Status | Phase-0 work |
|---|---|---|
| Numbering | ✅ built | reuse |
| Approvals / workflow | ✅ built | wire finance voucher approvals |
| Organisation (dimensions) | ✅ built (`core.org`) | branch/dept dimensions read from here |
| **Party master** | ❌ | shared customers/suppliers: `core.parties` — a plain Django TENANT_APPS package like `core.org` (no manifest, always-on; **permissions via kernel `core_permissions.py`**, not a module manifest). Party + roles customer/supplier + finance fields (terms, credit limit, currency, tax status, withholding category, bank details). UUID refs; HR `Employee` stays separate (a party may reference an employee for expense claims). |
| **Item master** | ❌ | `core.items` — same core-package shape. Code, name, unit, **HS code**, **tax category**, sale type. Shared by tax/stock/POS — decided. |
| **Background jobs** | 🟡 pattern exists | add a `run_scheduled_jobs` poller + a due-jobs table/registry, mirroring the existing `run_dispatcher`/`run_notifications` pollers (iterate active tenants via `schema_context` → `process_due_*`). Polling is the sanctioned interim (a real queue is F15/Celery, deferred). Drives depreciation/recurring/revaluation/close tasks. |
| HRMS payroll event | 🟡 **exists, needs enriching** | `payroll` ALREADY publishes `payroll.run.completed` on `mark_paid` (commands.py:578) but with a light payload (`run_id, pay_group_id, period, employee_count`). Phase-0 work = **enrich the payload to the dept-totals schema** (spec p12: gross+employer_contrib per dept, deductions, employer_liabilities, net_pay) and **add `payroll.run.reversed`** (declare in manifest `publishes`). Finance rejects if `Σgross+employer_contrib ≠ deductions+employer_liabilities+net_pay`; a cancelled run → `payroll.run.reversed` same `run_id`. |

Phase-0 "done": a test module uses numbering, party master, item master, a scheduled job, and approvals.

## Phase 1 — Ledger & posting engine (BUILD NOW)
The deterministic heart; built and proven before any other finance screen.

### Data model (tenant schema, `acc_*`; UUID refs only)
- `acc_account` — company, code, parent, type (asset/liability/equity/income/expense), **control type**
  (receivable/payable/stock/tax — accept postings only from their own module), currency, required dimensions.
  Chart = tree of group + posting accounts from a template; **deactivate, never delete** a used account.
- `acc_period` — company, fiscal year, start, end, status (open/soft-closed/hard-closed). Any year start
  (PK often Jul–Jun), monthly periods + adjustment periods.
- `acc_journal_entry` — company, number, date, period, status (draft/submitted/approved/posted/reversed),
  source reference, **idempotency key**, reversal_of.
- `acc_journal_line` — entry, account, party, debit, credit, currency, rate, base amounts, **dimensions**
  (fixed cols: branch/dept/cost-center/project + JSON for custom tags).
- `acc_balance` — account × period × dimensions → totals (rebuildable from lines; heavy reports read this).
- `acc_posting_rule` — event, conditions (branch on item category/dept/payment method), line templates,
  effective dates.
- `ar_open_item`/`ap_open_item`, `ar_allocation`/`ap_allocation` — open-item AR/AP (Phase 2 populates; tables
  defined here).

### Posting engine
Source module publishes an event with amounts/party/dimensions/source-id → finance picks the posting rule
(by event, company, date; branch on item/dept/method) → rule builds journal lines from the account mapping →
engine checks **balance, period open, mandatory dimensions, duplicates** → posts in **one DB transaction**.
A failure goes to an **exception queue** with the reason; a user fixes the mapping and **replays**.
Idempotency key = `(source_module, doc_type, doc_id, event, version)` — blocks the outbox's at-least-once
duplicates. Voucher lifecycle: **draft → submitted → approved → posted → reversed**; approval skipped when
no rule matches; **number assigned at posting** so posted series have no gaps.

### Engineering rules (from first commit)
Money = `Decimal` `NUMERIC(19,4)`, never float; rounding diffs → a named account. **Posting-integrity DB rules
are net-new to this repo** (no `RunSQL`/triggers/deferred constraints exist yet) — build them as **TENANT-schema
migrations** (never SHARED) tested across ≥2 tenant schemas:
- Debits = credits spans rows, so use a **`CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED`** that sums
  debit/credit per entry **at commit** — not a row CHECK.
- A **trigger blocks UPDATE/DELETE on posted journal lines**.
All posting goes through **one service** — no view or other module inserts lines. Period + number series
**locked inside** the posting transaction; use `numbering.next_number(doc_type, key=…, gapless=True)` (run in the
txn → posted series have no gaps; `key=` makes re-allocation idempotent). **Segregation of duties** (creator
can't approve their own payment) is **enforced in finance**, not by the workflow engine (verify the engine
doesn't auto-approve the submitter, and that "approval skipped when no rule matches" never silently self-approves).
Finance's own idempotency key `(source_module, doc_type, doc_id, event, version)` is still required — the events
inbox (`InboxProcessed`, unique `(event_id, handler)`) only dedupes redelivery of the *same* outbox row, not the
same business fact re-published or replayed from the exception queue. Permissions separate **create / approve /
post / pay / close**. Tests prove **replay-posts-once** and the module **works alone and with others**.

### Phase-1 statements (first set)
Trial balance, general ledger, P&L, balance sheet — reading `acc_balance`, each figure drilling to its source.
Reuse the reporting module's `register_dataset`/`run_dataset` + `render_html`/`html_to_pdf` (payroll already feeds
them). **Gap: the reporting module has no xlsx renderer** — add a small Excel export to reporting for the "export
to Excel" requirement. **Statement layouts are data** (IFRS / IFRS-for-SMEs / small-entity by company size;
**IFRS 18** P&L restructure effective 2027 — plan the layout now). The 5 capability Protocols (`LedgerPosting`,
`TaxCalculator`, `CreditCheck`, `BudgetCheck`, `PaymentStatus`, `EInvoiceProvider`) are added to
`core/contracts.py` like `WorkedTimeProvider`/`PieceworkProvider`; `LedgerPosting` ships in Phase 1, the rest with
their owning phase.

---
## LATER PHASES — designed now, built later

### Phase 2 — Daily books (AR/AP/treasury/basic tax + HRMS posting)
Open-item **receivables** (customer profile on party, invoices, credit/debit notes, receipts w/ allocation,
`CreditCheck`, collections/aging/statements/dunning, recurring billing) and **payables** (supplier profile,
bills, **3-way match** order/receipt/bill w/ tolerance, duplicate check, payment runs, advances/notes, expense
claims). **treasury** (bank/cash accounts each → one ledger account, receipts/payments/transfers, cheques incl.
post-dated/bounce-reopens-invoice, petty-cash imprest, **bank reconciliation** CSV/Excel/MT940 auto-match +
charge rules + lock, payment-file export per bank, cash forecast, loans/facilities). HRMS payroll event posts
the salary journal + payables; treasury clears salaries-payable on bank payment (HRMS never sees an account code).

### Phase 3 — Pakistan compliance (`l10n_pk`)
Sales tax on goods (FBR 18% + reduced/zero/exempt/3rd-schedule), **further tax 4%** on unregistered buyers,
provincial services tax (PRA/SRB/KPRA/BRA, ~15–16%), **withholding u/s 153** by category + filer status
(non-filers double), sales/purchase registers. **FBR digital invoicing** (`EInvoiceProvider` → licensed
integrator/PRAL: validate→post→store IRN→print QR; block business-invoice print until accepted; 6-yr records;
tier-1 Re-1/invoice fee to its own payable). **Additions (designed, later): Zakat & Ushr, WWF/WPPF, minimum tax
u/s 113, advance tax u/s 147, FBR return & annexure generation (sales-tax return, withholding statement u/s 165,
Annexure-C).** Every rate/threshold is effective-dated so old documents keep old rates; figures need a tax-adviser
check before release.

### Phase 4 — Point of sale (offline-first)
`pos` module (requires accounting+tax+treasury; optional stock/receivables). Outlets/terminals (own users,
cash drawer, receipt series, FBR registration), shifts (float→cash in/out→count→post the difference), selling
(barcode, price lists, role discount limits, hold/resume), payments (cash/card/wallet/split; credit sale when
receivables on), returns/exchanges vs original receipt w/ approval, **full offline** (client-generated IDs →
sync-twice-records-once), FBR per-sale real-time + 24h offline upload, one **summary journal per shift**. React
client built offline-first (service worker + local queue).

### Phase 5 — Control (assets / budgeting / close / multi-currency)
**assets**: register (category/location/custodian=HR employee/cost), create-from-bill or manual, CWIP until in
use, straight-line/declining-balance depreciation (auto monthly), transfer/revaluation/impairment/disposal,
**separate accounting & tax depreciation books**; **IFRS 16 leases (ROU) — designed, later**. **budgeting**:
budgets by account+dimension/month w/ versions, `BudgetCheck` (ignore/warn/block), available = budget − actuals
− open commitments, variance drill-down. **Period close** = a checklist the system partly runs (exception queue
empty, banks reconciled, subledgers agree with control accounts, depreciation/accruals/deferrals/revaluation
run, tax reconciled, period locked soft→hard, year-end moves profit to retained earnings). **Multi-currency
revaluation** at period end (open balances revalued; realised gain/loss on settlement). **Deferred tax (IAS 12)
— designed, later.** **IFRS 15 revenue recognition — designed, later.**

### Phase 6 — Scale (costing / bank APIs / consolidation)
**costing**: generic cost object (order/job/batch/project) collecting material (from stock) + labour (HR/
timesheets) + overhead (allocation rules); actual & standard costing w/ variance + profitability per order/
customer (stock keeps quantities/valuation; finance gets values). **Bank APIs** behind the payment-file
interface. **consolidation** (only if a 2nd company appears): intercompany posting, currency translation,
eliminations, group statements.

---
## AI core + AI automations — designed now, built after an AI core exists

**Owner requirement: build an AI core in the system first.** Define `core.ai` — a platform AI gateway
(capability `AIProvider`) offering: **completion/chat** (per-tenant model config, prompt templates), **document
extraction** (OCR + structured output from bills/receipts/bank statements), **embeddings + semantic search**,
with **guardrails, audit, per-tenant cost caps, and PII handling**. It integrates with the existing agent-tools
registry (F23) and reporting datasets. Every finance AI feature **consumes** `AIProvider`; none is built before
`core.ai` ships.

**Integrity rule for AI in finance (non-negotiable):** AI **suggests**; rules + humans **approve**; the ledger
stays deterministic and auditable. AI output is a *draft/suggestion* with a **confidence + rationale** that flows
through the same draft→approve→post workflow and never bypasses the posting-integrity constraints.

**Tier 1 (designed; build with the owning phase, after `core.ai`):**
- **Document → draft bill/expense** (OCR+LLM) — payables/expense: extract vendor/amounts/tax/lines, match to PO,
  suggest account+dimensions → draft bill.
- **Auto-coding + exception-queue assistant** — suggest posting account/dimensions; when a new event hits the
  exception queue, propose a posting rule from similar history.
- **AI bank reconciliation** — fuzzy description/pattern matching + contra-account suggestion for unmatched lines.
- **Natural-language finance queries** — "gross margin Q2 by department?" over `acc_balance`/dimensions with
  drill-down (rides the reporting module + agent-tools).

**Tier 2 (designed; later):** anomaly/fraud detection (duplicate payments, Benford/round-number, vendor-bank
changes, SoD breaches); ML cash-flow forecast + collections prioritisation + drafted reminders; period-close
copilot (variance narration, accrual drafts).

**Tier 3 (noted):** AI credit scoring, tax/HS-code classification, audit-sampling assistant, conversational
bookkeeping.

---
## Setup profiles (small→large)
A setup wizard applies a **profile** = a bundle of settings (modules, chart template, dimensions, approvals,
screens, close style). A company moves up later without migrating data. Configurable by users without code:
chart template, fiscal calendar, numbering, dimensions, posting rules, tax profiles, approval rules, payment
terms, print templates, statement layouts, custom fields. **Posting-integrity rules are NOT configurable.**

## Decided (locked with owner)
- One legal company per tenant at launch; company kept in the data model for later multi-company.
- HRMS publishes `payroll.run.completed` (Phase 0 work); dimensions = fixed columns + JSON.
- Item master → **core**. Salary bank file → **HRMS**. POS → **offline-first**.
- FBR connection → a private licensed integrator (vendor TBD before Phase 3 go-live — not a blocker now).
- Market additions (PK statutory, FBR returns, IFRS 16/15, deferred tax) and AI (Tier 1+2) + an **AI core** are
  all **in the design**, **built later** (not in the 0+1 build).

## Build order
Phases 0→6, each a slice (TDD + review + PR) like payroll/piecework. **Now: Phase 0 + Phase 1.** If the first
customer is sales-tax registered, Phase 3 must ship before their go-live. Store currency/rate/base amounts from
Phase 1 even though revaluation comes later.
