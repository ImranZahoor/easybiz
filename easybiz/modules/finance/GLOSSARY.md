# Finance

The `finance` module: the business-agnostic billing and accounts-receivable core. Any module feeds it Charges; it produces Invoices, tracks what is owed, and computes practitioner revenue-share. It has no clinical nouns — a consultation is just a Charge line with a source reference.

## Language

**Charge**:
A single billable item requested by any module (subject/patient ref, description, amount, source module). The generic unit of money owed.
_Avoid_: Fee, service (consumer words), bill line

**Invoice**:
The combined bill assembled from one or more Charges for a subject/encounter, carrying discounts, dues (partial balance), and credit notes. "One bill combining all departments."
_Avoid_: Bill, receipt (a receipt is proof of payment — see payments)

**Account (AR / AP)**:
A running balance against a Party — receivable (a Customer owes us, fed by sales) or payable (we owe a Supplier, fed by inventory purchasing). Finance owns both; the operational documents live in sales/inventory.
_Avoid_: Ledger (broader), balance

**Payer split**:
The division of an Invoice between a self-pay portion (settled via payments) and a third-party portion (pursued via claims).
_Avoid_: Sponsor, coverage

**Credit note**:
A recorded reduction against an Invoice (refund, correction, write-off).
_Avoid_: Debit note, adjustment (when precision matters)

**Revenue share**:
A practitioner's computed portion of collected charges; finance computes it, disbursement happens via payments/hr-payroll.
_Avoid_: Commission, payout (payout is the disbursement, not the computation)
