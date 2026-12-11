# easybiz diagnostics cluster — design (v1)

Dec 4, 2026 · @Imran · grilled design

Three ancillary clinical modules — **laboratory**, **radiology**, **blood-bank** — built as verticals over the commerce backbone (program ADR `docs/adr/0001`). A diagnostic test/study is a *service* Item sold through `sales` → `finance`; each module adds its own clinical workflow. Glossaries in each module dir.

## 1. Shared shape

A diagnostic request = a **service Item** sold (billing) + a **result workflow** (clinical). Orders arrive from a clinical module (OPD's `hospital.lab_order.placed` / `hospital.imaging_order.placed`) or as a walk-in sale. Verified results feed back as events into the ordering Visit's timeline (cross-module read-model); critical results alert via `notifications`.

## 2. laboratory (LIS)

- **Flow:** Order → Accession (sample) → analysis → Result → Verification → Report.
- **v1:** manual result entry; **analyser machine interface** (HL7/ASTM import) is a pluggable adapter, fast-follow.
- `requires` `sales`; references `patient`. Publishes `laboratory.result.verified`, critical-result alert.

## 3. radiology (RIS)

- **Flow:** Order → Study (modality) → Report (radiologist sign-off).
- **PACS/DICOM** image storage via a pluggable adapter — images live in PACS, not module tables. Heavy in-browser viewer deferred.
- `requires` `sales`; references `patient`. Publishes `radiology.report.finalized`.

## 4. blood-bank

- Rides on `inventory`: a **Blood unit** is a stocked Item (group, component, expiry).
- Adds **Donor** management, **Donation** → units, and **Crossmatch → Issue → Transfusion** to a recipient Patient.
- `requires` `inventory`; references `patient`.

## 5. Backbone revision used here

`sales` now sells **service Items** (no stock) as well as goods — the one change diagnostics needed; pharmacy/retail remain goods. Reflected in the commerce-backbone spec and inventory glossary.

## 6. Out of scope for v1

Analyser interface (fast-follow), home sample collection (logistics), lab-chain/collection-centre management, microbiology/histopathology special workflows, lab QC charts, in-browser DICOM viewer, blood-donor-drive campaigns.
