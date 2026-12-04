# Tax Compliance

The `tax-compliance` module: statutory e-invoicing. Produces QR tax invoices for a finance Invoice and tracks submission to the configured revenue authority. Optional and configurable per facility, because the mandate is notified-but-disputed and federal/provincial jurisdiction is contested.

## Language

**Tax authority**:
The revenue body an invoice is reported to (FBR federal, or a provincial revenue authority), selected per facility. May be none.
_Avoid_: Regulator, government (too broad)

**E-invoice**:
A tax-compliant invoice carrying the authority's required fields and a QR code, derived from a finance Invoice.
_Avoid_: Digital invoice, receipt

**Submission**:
The act and record of sending an E-invoice to the Tax authority (directly or via a licensed integrator), with a status.
_Avoid_: Filing, return (periodic returns are a different, out-of-scope concept)
