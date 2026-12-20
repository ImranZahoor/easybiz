# easybiz commerce backbone — design (v1)

Dec 4, 2026 · @Imran · grilled design

The generic horizontal modules every selling vertical rides on: **party**, **inventory**, **sales** — working with the **finance** cluster. No vertical re-implements these (program ADR `docs/adr/0001`). Glossaries in each module dir.

## 1. Modules & boundaries

| Module | Owns | Does NOT own |
|---|---|---|
| **party** | one contact identity; Customer/Supplier/Payer **roles** | clinical identity (patient), money balances |
| **inventory** | Items (**goods or service**), Stock+Batch/expiry (goods only), purchase-in (PO, goods receipt, supplier bill), purchase-out (issue/consumption) | the Invoice/AP ledger (finance), domain item attributes (verticals) |
| **sales** | Sale/Order, Lines, Returns; buyer = Customer and/or Patient ref | the Invoice (finance), stock math (inventory), payment receipt (payments) |
| **finance** (cluster) | the single **Invoice**, **AR + AP**, GL, charges | operational docs (sales/inventory) |

## 2. The two symmetric flows

- **Sell:** `sales` Sale → each Line becomes a finance **Charge** (via `billing.charge.requested`) and an `inventory` stock-out → finance issues the **Invoice** (AR) → `payments` settles it; `claims` covers any payer portion; `tax-compliance` e-invoices it.
- **Buy:** `inventory` purchase-in (PO → goods receipt) → supplier bill → finance **AP** → `payments` pays it.

`Charge` is the **one universal money-intake**: commercial (sales lines) and non-commercial (OPD consultation, lab) feed finance identically; a Charge optionally records its origin.

## 3. Identity

`party` is one contact; **Customer / Supplier / Payer are roles**, referenced by sales / inventory / claims respectively. `patient` is a **separate clinical identity** (its own module) that may link to a Party for billing.

## 4. Dependencies

`party`, `inventory`, `sales` hard-depend only on the **core kernel** and integrate with finance via the Charge capability/events. Verticals (`pharmacy`, retail, restaurant) `require` these. Removing a vertical never breaks the backbone.

## 5. Out of scope for v1

Multi-warehouse transfers optimisation, demand forecasting (ai), multi-currency, advanced pricing/promotions engine, full double-entry GL reporting suite.
