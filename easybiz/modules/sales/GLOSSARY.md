# Sales

The `sales` module: the generic commercial transaction — selling Items to a buyer. Reused by pharmacy counter, retail store, restaurant, and more. It records what was sold and feeds Charges to finance and stock movements to inventory; it does not own the Invoice (finance does).

## Language

**Sale**:
A commercial transaction selling one or more Items to a buyer, with lines, totals, and a status. Its money becomes a finance Invoice via Charges.
_Avoid_: Invoice (finance owns that), receipt (payments), bill

**Order**:
A sale intent not yet completed (cart/pending), used where selling is multi-step.
_Avoid_: Booking (scheduling word)

**Line**:
An Item + quantity + price on a Sale. Each line becomes a finance Charge and an inventory stock-out.
_Avoid_: Item (that is the product), row

**Buyer**:
Who a Sale is for — a Customer (party role) and/or, in clinical verticals, a Patient reference.
_Avoid_: Client, payer (payer settles, not necessarily the buyer)

**Return**:
A reversal of a Sale or lines, restoring stock and raising a finance credit note.
_Avoid_: Refund (that is the money side — payments/finance)
