# Hospital — Outpatient (OPD)

The `hospital` business module: outpatient clinical operations for a single clinic per tenant — the Visit and what happens inside it. It references **Patient** identity from the shared `patient` module and appointment *mechanics* from the `scheduling` module; it owns neither. Self-contained — it hard-depends only on the core kernel, and integrates with other modules via events.

## Language

**Appointment**:
The *clinical intent* for a Patient to see a Doctor — which patient, which doctor, the reason for visit. Its lifecycle is booked / confirmed / cancelled / no-show, and it may or may not result in a Visit. The time/slot/availability *mechanics* belong to the `scheduling` module, not here.
_Avoid_: Booking, slot (a slot is a scheduling-module concept, not the clinical intent)

**Visit**:
The *actual attendance* of a Patient with a Doctor, created at check-in. It carries the clinical record (notes, diagnosis) and charges. A Visit may arise from an Appointment or from a Walk-in. Also called an Encounter.
_Avoid_: Consultation (the clinical act performed during a Visit, not the Visit itself), session

**Walk-in**:
A Visit with no preceding Appointment — the Patient arrives and is seen the same day.
_Avoid_: Drop-in, unscheduled

**Doctor**:
In OPD, the clinician who sees the Patient during a Visit (carries the `doctor` role). A clinician is an `hr` Employee and the Department is an `org` unit; OPD references both by UUID and owns neither. Visiting/referring doctors who never log in are out of scope in v1.
_Avoid_: Physician, provider, consultant (and do not redefine Employee/Department here — see the hr and org modules)

**Consultation**:
The clinical act performed during a Visit, captured as light SOAP fields (Subjective / Objective / Assessment / Plan) plus free text. Not a record separate from the Visit.
_Avoid_: Encounter (that is the Visit), session

**Order**:
A request for a lab test or imaging study placed by the Doctor during a Visit. OPD records it and emits an order event; results come from the laboratory/radiology modules.
_Avoid_: Referral, requisition

**Follow-up**:
A due-date flag set on a Visit indicating the Patient should return. OPD emits an event for it; reminder delivery is the notifications module's job.
_Avoid_: Recall, review

**Consultation Tariff**:
The reference fee for a consultation, held per Doctor (or visit-type) as clinical reference data and emitted as a *suggested* amount on a completed Visit. It is a price list entry, not an accounting record — AR, invoices, tax, and payments belong to the finance module.
_Avoid_: Charge, bill, invoice, receivable (those are finance-module terms)

**Receptionist**:
The front-desk role that registers Patients, books and manages Appointments, and checks Patients in. Payment collection is not a hospital v1 capability — it belongs to the finance module.
_Avoid_: Front desk (acceptable as informal alias), clerk

**Module Admin**:
The role that manages the module's reference data and settings — departments, doctor profiles, and schedules.
_Avoid_: Administrator (ambiguous with platform-level admin)
