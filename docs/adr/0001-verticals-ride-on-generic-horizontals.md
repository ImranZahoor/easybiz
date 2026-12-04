# Verticals are thin layers over generic horizontal modules; no module re-implements commerce

## Status

accepted

## Context & decision

easybiz separates **generic horizontal modules** — `party` (customers/suppliers/payers), `inventory` (items, stock, batch/expiry, purchasing), `sales` (selling items to a buyer), and the `finance` cluster (invoices, AR/AP, payments, claims, tax) — from **vertical modules** that customize them for a domain (`pharmacy`, and later retail, restaurant, lab-as-a-service, etc.).

A vertical **does not** re-implement sales, purchasing, stock, or billing. It **depends on** the generic modules (manifest `requires`) and adds only what is genuinely domain-specific. Example: `pharmacy` adds drug attributes on inventory Items, prescription-linked dispensing, a controlled-drug register, and GS1 track-and-trace — nothing else; its counter sale *is* a `sales` Sale, its stock *is* `inventory`, its bill *is* a `finance` Invoice.

## Considered options

- **Each vertical owns its own sales/purchase/stock/billing** — rejected (it was the first pharmacy draft): massive duplication, divergent commerce logic per vertical, and no shared reporting.

## Consequences

- Verticals are the first modules with real `requires` dependencies on other modules. Self-containment still holds: removing a vertical never breaks the generic modules; only the reverse, which is the expected direction of a dependency.
- `finance` owns the single Invoice (+ AR/AP); `sales`/`inventory` own operational documents that feed it; `Charge` is the one universal money-intake for both commercial and non-commercial sources (e.g. clinical consultations).
- `party` holds one contact identity; Customer/Supplier/Payer are roles over it. `patient` stays a separate clinical identity, linkable to a party for billing.
