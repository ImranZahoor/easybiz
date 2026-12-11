# easybiz compliance, reporting & integration — design (v1)

Dec 4, 2026 · @Imran · grilled design

Three cross-cutting modules — **reporting**, **quality-compliance**, **interoperability** — plus where the Pakistan regulatory pieces land. All read from other modules; none own clinical data. Glossaries in each module dir.

## 1. reporting

Cross-module analytics: Reports, Dashboards, KPIs built by reading module data/events. Owns no source data; a report-builder for custom views. Same read-model principle as the EMR.

## 2. quality-compliance

Governance: **PHC standards checklists + KPIs**, **incident & complaint registers**, **infection surveillance**. (Emergency owns the MLC register.) Feeds regulatory reporting.

## 3. interoperability

Generic adapter layer to external standards/authorities:
- **HL7 FHIR** API/export (Patient/Encounter/Observation; identity reuses `patient` external IDs).
- **DHIS2** and notifiable-disease government reporting.
- **Provincial Commission / Sehat** endpoints.
Pluggable **adapters/profiles** per tenant/facility; stores mappings + submission logs, not records.

## 4. Pakistan regulatory landing

- **Punjab HMIS mandate** (real-time Commission link for OPD/emergency/lab/radiology/pharmacy + incident reporting): met by `interoperability` **Submission** push + `quality-compliance` registers; **configurable and optional per province**.
- **Universal patient ID (UPRS)**: reuses `patient` external-identifier list; FHIR identity mapping in `interoperability`.
- **Government reporting (DHIS2 / notifiable diseases)**: generated via interoperability adapters + compliance definitions, per province.

## 5. Dependencies

All three reference other modules read-only (by UUID / via events / read-models) and hard-depend only on the **core kernel**. Enabling/disabling them never affects source modules.

## 6. Out of scope for v1

Advanced BI/warehouse, real-time streaming analytics, bi-directional external record import (beyond identity), full accreditation-management workflow, per-province rule packs beyond config toggles.
