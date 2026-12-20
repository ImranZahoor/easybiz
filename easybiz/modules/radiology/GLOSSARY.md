# Radiology (RIS)

The `radiology` module: a service vertical over the commerce backbone plus an imaging reporting workflow. A study is a *service* Item sold via `sales` → `finance`; image storage is a pluggable PACS adapter. `requires` `sales` (+ references `patient`).

## Language

**Study**:
An imaging examination ordered for a Patient (the billable service Item + its captured images).
_Avoid_: Scan, exam (fine informally), procedure

**Modality**:
The imaging technique/equipment type (X-ray, CT, MRI, ultrasound).
_Avoid_: Machine, device

**Report**:
The radiologist's finalised interpretation of a Study, released to the ordering clinician.
_Avoid_: Result (lab word), reading

**PACS**:
The picture archive the module integrates with via an adapter to store/reference Study images (DICOM). Images live there, not in the module's own tables.
_Avoid_: Archive, storage (ambiguous)
