# Pharmacy

The `pharmacy` module: a thin vertical over `sales` + `inventory` (+ `patient`). It adds only what is specific to dispensing medicine; its counter sale *is* a `sales` Sale, its stock *is* `inventory`, its bill *is* a `finance` Invoice. It `requires` the commerce backbone (ADR `docs/adr/0001`).

## Language

**Drug** (medicine):
An `inventory` Item carrying pharmaceutical attributes — generic + brand name, strength, form, and drug **schedule**.
_Avoid_: Product, item (those are the generic concept this extends)

**Formulary**:
The facility's approved list of Drugs.
_Avoid_: Catalogue, list

**Dispense**:
Fulfilling a prescription as a `sales` Sale of Drug Items to a Patient, with dispensing validation. The money and stock flow through the generic modules.
_Avoid_: Issue (that is a non-sale inventory movement), sell (OTC counter sale is just a Sale)

**Controlled-drug register**:
The statutory record of controlled-substance receipts, dispenses, and running balance, by prescriber/patient — kept beyond ordinary stock movements.
_Avoid_: Narcotics log, register (ambiguous)

**GS1 DataMatrix** (serial):
The 2D barcode carrying a medicine's serial + batch + expiry, captured at receipt and dispense for track-and-trace. Legacy non-serialised stock is still accepted.
_Avoid_: Barcode (ordinary 1D), QR
