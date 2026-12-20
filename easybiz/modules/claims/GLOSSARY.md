# Claims

The `claims` module: third-party payers. Handles the non-self-pay portion of a finance Invoice — panel/corporate accounts, insurance, Sehat Card, and welfare/zakat — including eligibility, pre-authorisation, claim submission, and tracking.

## Language

**Payer**:
A third party that settles part of an Invoice instead of the patient: a panel/corporate account, an insurer, Sehat Card, or a welfare/zakat fund.
_Avoid_: Sponsor, insurer (insurer is one kind of payer)

**Pre-authorisation**:
A Payer's approval, obtained before service, to cover a planned cost up to a limit.
_Avoid_: Approval, sanction

**Claim**:
A request to a Payer to settle their portion of an Invoice, with a lifecycle (draft / submitted / accepted / rejected / paid).
_Avoid_: Bill, invoice (the invoice is finance's; the claim is the payer-facing request)

**Claim pack**:
The documents and data assembled for a Claim (eligibility proof, CNIC, itemised services, pre-auth reference).
_Avoid_: Bundle, dossier
