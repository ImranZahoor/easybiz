# Payments

The `payments` module: money-*in*. Records how self-pay balances on finance Invoices are settled, reconciles receipts, and closes cashier shifts. Gateway integrations are pluggable per-tenant adapters.

## Language

**Payment**:
A recorded receipt of money against an Invoice, by a Payment method.
_Avoid_: Transaction (too generic), charge (that is money owed — see finance)

**Payment method**:
How money arrived: cash, card, bank transfer, or a local wallet (Raast, JazzCash, Easypaisa).
_Avoid_: Channel (a notifications word), mode

**Gateway adapter**:
A pluggable, per-tenant integration to an external payment/wallet provider. Swapping providers is configuration, not code.
_Avoid_: Processor, driver

**Reconciliation**:
Matching received Payments to Invoices and to provider/bank settlement records.
_Avoid_: Settlement (that is the provider's side)

**Cashier shift**:
A front-desk cash session opened and closed with counted totals, grouping the Payments taken during it.
_Avoid_: Till, drawer (hardware, not the session)
