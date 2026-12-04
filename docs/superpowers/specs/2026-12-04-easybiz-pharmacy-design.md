# easybiz pharmacy — design (v1)

Dec 4, 2026 · @Imran · grilled design

A thin vertical over the commerce backbone. Pharmacy adds only medicine-specific concerns; its sale is a `sales` Sale, its stock is `inventory`, its bill is a `finance` Invoice (program ADR `docs/adr/0001`). Terms: `easybiz/modules/pharmacy/GLOSSARY.md`.

## 1. Scope

**Pharmacy owns (specific):** drug attributes on an inventory Item (generic/brand, strength, form, **schedule**), **formulary** (approved list), **prescription-linked dispensing** (a Sale referencing a prescription + patient, with dispensing validation), **controlled-drug register**, **GS1 DataMatrix track-and-trace** (serial + batch + expiry; legacy stock still accepted).

**Pharmacy does NOT own (generic):** batch/expiry/lot, stock, suppliers, purchasing, counter sale, returns — all from `inventory`/`sales`; invoice/AR from `finance`; receipts/cashier shift from `payments`.

## 2. Dispensing

- **OTC/counter**: a plain `sales` Sale of Drug Items to a Customer or walk-in.
- **Prescription**: a `sales` Sale referencing a Patient + prescription (free-text from OPD v1; structured once the drug master is shared), with controlled-drug and formulary validation.
- Every dispense = inventory stock-out + finance Charge, through the backbone.

## 3. Regulatory

- **GS1 DataMatrix** captured at goods-receipt and dispense; serials stored; non-serialised legacy stock accepted during transition (mandate from Oct 2026).
- **Controlled-drug register** kept distinct from ordinary stock movements.

## 4. Dependencies & seams

`requires`: `sales`, `inventory`. `optional`: `patient` (for prescription dispensing). Integrates with finance via the Charge path. Removing pharmacy does not break the backbone.

## 5. Out of scope for v1

Pharmacy chain/multi-branch, medicine home delivery (logistics), unit-dose ward dispensing (inpatient), drug-interaction/allergy knowledge base (shared terminology/clinical-decision, later), structured prescription linkage (awaits shared drug master).
