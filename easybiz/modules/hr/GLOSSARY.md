# HR

The `hr` module: the staff directory and people processes. Owns the Employee (the one record a clinician, nurse, or admin *is*). References `org` for Departments, reuses `timesheets` for attendance and `scheduling` for rosters.

## Language

**Employee**:
A person the tenant employs or engages, optionally linked to a core User, assigned to a Department (`org`), with a designation and an employment type. For clinicians it also carries specialty, license, and clinical role. The record clinical modules reference as "the doctor/nurse".
_Avoid_: Staff (collective), practitioner (dissolved — a clinician is an Employee), user (login only)

**Employment type**:
Whether an Employee is payroll, non-payroll, or external/visiting. Drives payroll inclusion and lets external clinicians sit in the same directory.
_Avoid_: Role (that is a permission concept), category

**Credential**:
A recorded license or qualification for an Employee, with expiry — the basis of credentialing alerts.
_Avoid_: Certificate, document

**Roster**:
An Employee's assigned shifts, held as `scheduling` bookings (staff = Resource). HR does not own a calendar engine.
_Avoid_: Rota (alias), schedule (scheduling's word)
