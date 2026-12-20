# Inpatient

The `inpatient` module: admitted-patient care. Owns the Admission encounter and nursing workflow; reuses `scheduling` for bed/ward allocation and `finance` for charges. References `patient`, the treating clinician (`hr` Employee), and `org` Departments.

## Language

**Admission**:
An admitted-patient encounter with an Admit → Transfer → Discharge lifecycle. Inpatient's own clinical slice, distinct from an OPD Visit.
_Avoid_: Visit (that is OPD), stay (acceptable informal), case

**Transfer**:
A move of an Admission between beds/wards/services during the stay.
_Avoid_: Shift, move

**Bed occupancy**:
An Admission's hold on a bed, where the bed is a `scheduling` Resource. Inpatient does not own bed booking.
_Avoid_: Bed management (that lives in scheduling)

**Medication Administration Record (MAR)**:
The nurse's record of drugs given against an Admission.
_Avoid_: Chart, drug sheet

**Handover**:
The structured transfer of care between nursing shifts.
_Avoid_: Signout, report
