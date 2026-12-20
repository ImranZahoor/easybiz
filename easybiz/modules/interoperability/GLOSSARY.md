# Interoperability

The `interoperability` module: a generic adapter layer to external standards and authorities (HL7 FHIR, DHIS2, provincial Commission/Sehat endpoints). It reads from modules and maps to external formats; it stores mappings and submission logs, not clinical records.

## Language

**Adapter**:
A pluggable integration to one external system/standard, configured per tenant/facility.
_Avoid_: Connector, driver (when precision matters)

**Profile**:
A mapping from easybiz data to an external format/resource set (e.g. a FHIR profile, a DHIS2 dataset).
_Avoid_: Schema, template

**FHIR resource**:
An HL7 FHIR representation (Patient, Encounter, Observation, …) produced by mapping easybiz data — identity reuses `patient` external IDs.
_Avoid_: Record, document

**Submission**:
A push of mapped data to an external authority, with status (e.g. the Punjab HMIS real-time link, DHIS2 return).
_Avoid_: Export, upload (ambiguous)
