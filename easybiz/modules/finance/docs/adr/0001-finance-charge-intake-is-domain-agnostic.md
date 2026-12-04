# Finance takes generic Charges; it has no clinical (or any domain) nouns

## Status

accepted

## Context & decision

Any module turns a domain happening into money by requesting a **Charge** — via the `Billing` capability or a generic `billing.charge.requested` event (subject ref, description, amount, source module). Finance assembles Charges into Invoices and tracks AR. Its schema contains **no "visit", "patient", or "consultation"** — only a Charge with a subject UUID and a source tag. OPD's `hospital.visit.completed` (with a suggested tariff) is mapped to a Charge by the consumer side, not by finance.

## Considered options

- **Model clinical/encounter billing directly in finance** — rejected: welds the financial core to healthcare and blocks reuse by every other vertical; each domain would fork the ledger.

## Consequences

- Finance, payments, claims, and tax-compliance are reusable across all verticals.
- Reporting that needs clinical context joins finance data with the source module's by UUID.
- A suggested amount from a clinical module is advisory; finance owns the authoritative charge.
