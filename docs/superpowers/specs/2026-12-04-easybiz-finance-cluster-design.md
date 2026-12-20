# easybiz finance cluster — design (v1)

Dec 4, 2026 · @Imran · grilled design

The business-agnostic money backbone: four cooperating modules — **finance**, **payments**, **claims**, **tax-compliance** — reusable by every vertical. Glossaries in each module dir; key decision: `easybiz/modules/finance/docs/adr/0001`.

## 1. Module split

| Module | Owns |
|---|---|
| **finance** | Charges → one combined Invoice → AR; discounts, dues, credit notes, statements, GL/AP; practitioner revenue-share computation |
| **payments** | Money-in: methods (cash/card/bank/Raast/JazzCash/Easypaisa), reconciliation, cashier shift open/close; pluggable gateway adapters |
| **claims** | Third-party payers (panel/corporate/insurance/Sehat/welfare): eligibility, pre-auth, claim submission + tracking |
| **tax-compliance** | FBR/provincial e-invoicing: QR e-invoice, submission tracking, licensed-integrator route; optional per facility |

## 2. The charge-intake seam (ADR: finance/0001)

Any module requests a **Charge** via the `Billing` capability or a generic `billing.charge.requested` event (subject ref, description, amount, source module). Finance has **no domain nouns**. OPD's `hospital.visit.completed` (suggested tariff) is mapped to a Charge on the consumer side; the suggested amount is advisory, finance owns the authoritative charge.

## 3. Billing flow

1. Charges accumulate into one combined **Invoice** per subject/encounter (discounts, dues, credit notes).
2. The Invoice is **payer-split**: self-pay portion → **payments**; third-party portion → **claims**.
3. **payments** records receipts, reconciles, and closes cashier shifts.
4. **claims** runs pre-auth → claim pack → submission → tracking for its portion.
5. **tax-compliance** (if enabled for the facility) renders a QR **e-invoice** and tracks **submission** to the configured **tax authority**.
6. **finance** computes practitioner **revenue-share** from collected charges; disbursement flows to payments/hr-payroll.

## 4. Events (indicative)

- finance: `finance.charge.recorded`, `finance.invoice.issued`, `finance.invoice.settled`, publishes `billing` capability; subscribes `billing.charge.requested`.
- payments: `payments.payment.recorded`, `payments.shift.closed`.
- claims: `claims.preauth.decided`, `claims.claim.submitted`, `claims.claim.settled`.
- tax-compliance: `tax.einvoice.submitted`, `tax.einvoice.accepted/rejected`.

## 5. Dependencies

Each hard-depends only on the **core kernel**. Within the cluster, modules reference each other's records by UUID and integrate via events/capabilities — payments/claims/tax are each independently installable; finance is the hub they orbit. No clinical module is a dependency.

## 6. Pakistan specifics & defensiveness

- Tax authority + e-invoicing **off by default, enabled per facility**; configurable FBR vs provincial authority and rates (jurisdiction is disputed).
- Local wallets (Raast/JazzCash/Easypaisa) are payment methods with reconciliation.
- Sehat/welfare treated as Payers in claims.

## 7. Commerce reconciliation (with the generic backbone)

Finance is the money half of the commerce backbone (program ADR `docs/adr/0001`):

- **One Invoice, owned by finance.** `sales` owns the commercial Sale (items/qty/price/returns); it feeds **Charges** to finance, which issues the single Invoice. There is no separate sales-invoice.
- **`Charge` is the one universal money-intake** — commercial (sales lines) and non-commercial (OPD consultation, lab) feed finance identically.
- **AR and AP are symmetric and both in finance.** Sell: sales → Charge → Invoice (AR). Buy: `inventory` purchase/goods-receipt → supplier bill → **AP**. Both settled via `payments`.
- **Identity via `party`.** Customer/Supplier/Payer are roles over a shared Party; finance Accounts hang off Parties. `patient` is separate clinical identity, linkable to a Party for billing.

## 8. Out of scope for v1

Full double-entry GL reporting suite, budgeting/cost-per-department, multi-currency, automated fraud/leakage detection (ai module), payroll disbursement mechanics (hr-payroll), periodic tax returns.
