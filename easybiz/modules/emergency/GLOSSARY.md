# Emergency

The `emergency` module: emergency-department intake and triage. Reuses `scheduling` for bed/bay allocation; references `patient` and the treating clinician (`hr` Employee). May convert to an Admission (`inpatient`).

## Language

**ER registration**:
Fast intake of an emergency arrival, allowing a minimal/unidentified patient record to be completed later.
_Avoid_: Admission (ER reg precedes and may or may not lead to one)

**Triage**:
Priority assessment on arrival that orders patients by clinical urgency.
_Avoid_: Assessment, sorting

**Medico-legal case (MLC)**:
A statutory register entry for cases with legal implications (assault, accident, poisoning) with the required particulars.
_Avoid_: Police case, incident (incident is a quality concept)
