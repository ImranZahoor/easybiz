# easybiz patient — design (v1)

Dec 4, 2026 · @Imran · grilled design

The shared patient registry / master patient index for the easybiz HMS program — *who a person is*. Every clinical module references a Patient by UUID; none own patient identity (so removing a clinical module never orphans references). Terms: `easybiz/modules/patient/GLOSSARY.md`. Decisions: `easybiz/modules/patient/docs/adr/`.

## 1. Scope

Register and maintain the Patient record and the identifiers/links around it.

**In v1:** Patient demographics (name, DOB/age, sex, phone, address) · optional **CNIC** · system-generated **MRN** (identity key) · typed **external identifiers** (UPRS, Sehat, …) · **household/guardian** link · search by CNIC/phone · printable **QR patient card** · soft **duplicate warning** · allergies list (referenced by clinical modules) · patient status (active / inactive / deceased).

## 2. Identity model

- **MRN** is the identity key other modules reference (ADR 0001). Generated here; optional prefix (setting).
- **CNIC** optional and non-mandatory — never the key.
- **External identifiers** are `(type, value)` rows, so a Patient can carry a Commission UPRS id, Sehat Card ref, etc., without overloading the MRN. A "universal patient id" mandate is satisfied additively.
- **Household link** is a single self-referential guardian/household association (one phone → several Patients; dependents → guardian). Not a relationship graph.

## 3. Duplicates & merge

Registration soft-warns on exact CNIC or (phone + name + DOB) match and allows override. **Merge is deferred** — a known, deliberate gap. When built it emits `patient.merged` carrying surviving + merged MRNs so every module re-points its UUID references.

## 4. Data protection

No comprehensive PK data-protection law as of Oct 2026, but health data is treated as sensitive. In-module: PII access is permission-gated and **audited** (core audit); `patient.record.*` permissions flagged `sensitive`; demographic/identifier fields marked as field-level-encryption candidates. Encryption-at-rest and data residency ("host in Pakistan") are **platform/deployment** concerns, not built here.

## 5. Permissions, roles & access composition

- Permissions: `patient.record.read` (sensitive), `patient.record.manage` (sensitive).
- Clinical-module roles do **not** inherit patient access. A tenant's front-desk/clinician roles are provisioned with patient perms alongside their own (e.g. `hospital_receptionist` + `patient.record.manage`). This keeps the registry self-contained while clinical modules remain usable.

## 6. Events

**Publishes:** `patient.registered`, `patient.updated`, `patient.deactivated`, and (later) `patient.merged`.
**Subscribes:** none in v1.

## 7. Dependencies & seams

Hard-depends only on the **core kernel** (users/iam/audit/events). Seams: emits identity events that clinical modules and `notifications` consume. `requires: []`, `optional: []`.

## 8. Out of scope for v1

Patient-merge tooling, full family-relationship graph, patient portal/app self-registration, field-level encryption implementation, data-residency hosting, OCR import of old records, deduplication automation beyond the soft warning.
