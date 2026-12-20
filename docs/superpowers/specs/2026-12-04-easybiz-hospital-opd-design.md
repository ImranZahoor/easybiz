# easybiz hospital-opd — design (v1)

Dec 4, 2026 · @Imran · grilled design

The outpatient (OPD) clinical module of the easybiz HMS program. One of ~two dozen modules in the program decomposition (see root `GLOSSARY-MAP.md`); this doc covers **OPD v1 only**. Terms: `easybiz/modules/hospital/GLOSSARY.md`. Decisions: `easybiz/modules/hospital/docs/adr/`.

## 1. Scope

OPD clinical operations for a single clinic per tenant: registering a visit intent, seeing the patient, and recording the consultation. Clinically complete, financially thin.

**In v1:** Appointment (clinical intent) · Visit (encounter) with check-in · Consultation (SOAP + free text) · vitals capture · free-text diagnosis · printable free-text e-prescription · follow-up flag · lab/imaging order placement · suggested consultation tariff.

**Roles:** `hospital_receptionist` (register visits, manage appointments, check-in), `hospital_doctor` (record the consultation on own visits), `hospital_admin` (manage OPD reference data/settings). RBAC-only in v1; clinical/patient permissions flagged `sensitive`. Single facility per tenant.

## 2. Dependencies & seams (self-contained)

Hard-depends only on the **core kernel**. Everything else is a seam — OPD stays functional when the other module is absent.

- **patient** — Patient identity, MRN, allergies. Referenced by UUID. (Shared registry; OPD does not own the patient.)
- **org / hr** — Department (`org` unit) and the treating clinician (`hr` Employee). Referenced by UUID.
- **scheduling** — slot/availability/queue mechanics. OPD keeps only the *clinical* appointment; v1 does a free-form datetime + same-doctor/same-time double-booking guard until scheduling exists.
- **finance** — charging/invoice/tax/AR/payments. OPD holds a *suggested* tariff only, no money state.
- **laboratory / radiology** — fulfil orders and return results. OPD places and emits orders; subscribes to results later.
- **notifications** — SMS/WhatsApp. OPD emits events (e.g. follow-up due); delivery is elsewhere.

Manifest: `requires: []`, `optional: []` — integration is events-only, never a declared module dependency or cross-module FK.

## 3. Entities (OPD-owned)

- **Visit** — the encounter; created at check-in from an Appointment or as a walk-in. Carries the consultation (SOAP + free text), vitals, free-text diagnosis, e-prescription lines, orders placed, follow-up due date, and a suggested tariff. No AR/payment state.
- **Appointment** — clinical intent (patient-ref, doctor-ref, datetime, reason, status: booked/confirmed/cancelled/no-show). One Appointment → at most one Visit.
- OPD reference/settings data (e.g. consultation tariff per doctor/visit-type, MRN prefix).

Patient, MRN, Doctor, Department, allergies are **referenced**, not owned (see patient / hr / org). The longitudinal "EMR" is a cross-module read-model, not a table here (ADR 0002); v1 history shows OPD visits only.

## 4. Events

**Publishes:** `hospital.patient.registered` *(if OPD triggers registration)*, `hospital.appointment.booked`, `hospital.appointment.cancelled`, `hospital.visit.started` (check-in), `hospital.visit.completed` (patient/doctor/dept refs + suggested tariff), `hospital.lab_order.placed`, `hospital.imaging_order.placed`, `hospital.followup.due`.

**Subscribes:** `core.membership.removed` → deactivate the Doctor's OPD-side state; (later) lab/radiology result events.

## 5. Screens (shell)

- **Reception:** Patients (search/register via patient module), Appointments (book/manage), Check-in.
- **Doctor:** My Schedule, Consultation (the Visit record).
- **Admin:** Doctors/Departments (via hr / org), Tariffs, Settings.

Each is a manifest `menu` entry gated by the matching permission; nav decoration in `frontend/apps/shell/src/app/menuToNav.ts`.

## 6. Out of scope for OPD v1

IPD/admissions/wards, pharmacy dispensing, lab/radiology result capture, insurance/claims, payment collection, consultation templates & specialty tools, drug formulary & interaction/allergy alerts, ICD/procedure coding, treatment-plan cost estimates, digital consent, medical-records-department file tracking, vitals trend charts, cross-module patient timeline, patient portal, multi-facility, patient-merge, ABAC "own-patients-only" visibility.

## 7. Open items (grill when the dependency module is reached)

- Exact `hospital.visit.completed` payload once `finance` tariff/charge contract is grilled.
- Whether MRN generation moves to the core numbering-series service (F7) when it exists.
- Appointment delegation contract once `scheduling` is grilled.
