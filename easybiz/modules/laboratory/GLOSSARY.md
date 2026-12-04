# Laboratory (LIS)

The `laboratory` module: a service vertical over the commerce backbone plus a lab result workflow. A test is a *service* Item sold via `sales` → `finance`; the LIS adds order→result handling. `requires` `sales` (+ references `patient`).

## Language

**Test**:
A diagnostic analysis offered by the lab, defined as a *service* Item (no stock). Panels group tests.
_Avoid_: Investigation, procedure (when precision matters)

**Order**:
A request for one or more Tests for a Patient, arriving from a clinical module (e.g. `hospital.lab_order.placed`) or a walk-in sale.
_Avoid_: Requisition, referral

**Accession** (sample):
A received specimen registered against an Order, identified for tracking through analysis.
_Avoid_: Specimen (fine informally), barcode

**Result**:
The measured value(s) for a Test on an Accession, before verification.
_Avoid_: Report (the issued document), reading

**Verification**:
Clinical sign-off that releases Results as a Report. Only verified Results feed back to clinicians.
_Avoid_: Approval, validation

**Critical result**:
A Result outside safe bounds that triggers an immediate alert to the ordering clinician (via notifications).
_Avoid_: Abnormal, panic value (acceptable alias)
