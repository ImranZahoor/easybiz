# Org (core service)

The core `org` service: the single source of organisational structure. Clinical, scheduling, HR, and reporting all reference its units by UUID, so no business module owns Departments. Hierarchical-capable, used flat in v1.

## Language

**Facility**:
A physical site of the tenant (clinic/hospital building). One per tenant in v1.
_Avoid_: Branch, location (multi-branch is deferred)

**Department**:
An organisational unit of a Facility (e.g. Cardiology, Pediatrics) that staff belong to and clinical/operational work is grouped under.
_Avoid_: Specialty (a clinician attribute), ward (a physical bed group — scheduling/inpatient)

**Unit**:
A sub-division of a Department, when finer structure is needed. Optional; the hierarchy may be flat.
_Avoid_: Team, section
