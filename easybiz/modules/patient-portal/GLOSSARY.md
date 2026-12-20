# Patient Portal

The `patient-portal` module: the patient-facing self-service app. Consumes existing module APIs (scheduling, results read-model, prescriptions, payments) and introduces patient login. Owns portal identity/preferences, not clinical data.

## Language

**Portal account**:
A patient's login to the portal, linked to a `patient` record. This is where a Patient becomes a login user (not the case in clinical modules).
_Avoid_: User (core staff login), patient (the clinical record)

**Self-service**:
Actions a patient performs themselves — booking, viewing results, prescriptions, paying.
_Avoid_: Portal (the whole thing), online services
