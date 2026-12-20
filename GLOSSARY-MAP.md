# Glossary Map

easybiz is a modular ERP. The core platform (`easybiz/core/*`) is domain-agnostic; each business capability is a **self-contained module** under `easybiz/modules/<id>/` that can be installed or removed without breaking others (cross-module references are by UUID value and integration is via domain events / capability contracts, never cross-module foreign keys).

Two architectural principles shape the program:
- **Generic horizontals vs thin verticals** (program ADR `docs/adr/0001`): generic modules (`party`, `inventory`, `sales`, the `finance` cluster, `scheduling`, `notifications`) carry reusable logic; vertical modules (`hospital-opd`, `pharmacy`, later retail/restaurant/lab) customize them and `require` them. Removing a vertical never breaks a horizontal.
- **No god-modules**: the longitudinal patient "EMR" is a cross-module read-model, not a table (`hospital/docs/adr/0002`).

The **Hospital Management System** is a *program* of the modules below. Each is grilled and documented one at a time, then built per requirements. See each module's own `GLOSSARY.md` and `docs/adr/`.

## Contexts

### Identity & directory
- **party** (`easybiz/modules/party/`): one contact identity; Customer/Supplier/Payer roles. _Status: **grilled & documented**._
- **patient** (`easybiz/modules/patient/`): shared clinical identity / MPI — MRN, CNIC, external/UPRS id, household links. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-patient-design.md`)._
- **org** (core service, `easybiz/core/org/`): facility → Department → unit org structure, referenced by HR, clinical, scheduling, reporting. _Status: **grilled & documented** (people-erp spec)._
- **clinician = HR Employee**: a clinician is an `hr` Employee with clinical attributes (specialty, license, clinical role); external/visiting clinicians are non-payroll Employees. There is **no standalone `practitioner` module**. _Status: **grilled & documented** (people-erp spec)._

### Commerce (generic horizontals)
- **inventory** (`easybiz/modules/inventory/`): Items, stock, batch/expiry, purchase-in/out, suppliers. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-commerce-backbone-design.md`)._
- **sales** (`easybiz/modules/sales/`): sell Items to a buyer; feeds finance Charges + inventory stock-outs. _Status: **grilled & documented** (commerce-backbone spec)._
- **finance / payments / claims / tax-compliance**: the money cluster — one Invoice + AR/AP, money-in, third-party payers, e-invoicing. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-finance-cluster-design.md`)._

### Cross-cutting generics
- **scheduling** (`easybiz/modules/scheduling/`): bookings, availability, slots, queues/tokens, kiosk. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-scheduling-design.md`)._
- **notifications** (`easybiz/modules/notifications/`): SMS/WhatsApp/email/in-app/push. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-notifications-design.md`)._

### Clinical
- **hospital-opd** (`easybiz/modules/hospital/`): outpatient clinical operations — Visit, consultation, vitals, diagnosis, e-prescription, follow-up, order placement. _Status: **v1 grilled & documented** (`specs/2026-12-04-easybiz-hospital-opd-design.md`)._
- **inpatient**, **emergency**, **theatre**, **icu**: admission/nursing, ER/triage, operating theatre, critical care. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-inpatient-cluster-design.md`)._
- **laboratory**, **radiology**, **blood-bank**: ancillary clinical services (verticals over the commerce backbone). _Status: **grilled & documented** (`specs/2026-12-04-easybiz-diagnostics-cluster-design.md`)._
- **specialty packs** (dental, dialysis, maternity, eye, physio, vaccination, oncology, nicu, cardiac, mental-health): thin clinical extensions over Visit/Admission, build-on-demand. _Status: **pattern grilled & documented** (`specs/2026-12-04-easybiz-specialty-packs-design.md`); individual packs deferred._

### Verticals over commerce
- **pharmacy** (`easybiz/modules/pharmacy/`): thin vertical over sales+inventory(+patient) — drug attributes, prescription dispensing, controlled-drug register, GS1 track-and-trace. _Status: **grilled & documented** (`specs/2026-12-04-easybiz-pharmacy-design.md`)._
- (later) **retail**, **restaurant**: other thin verticals over the same backbone. _Status: not grilled._

### Operational / ERP
- **hr**, **payroll**, **assets** (ERP; `org` is core, `timesheets` provides attendance). _Status: **grilled & documented** (`specs/2026-12-04-easybiz-people-erp-cluster-design.md`)._

### Compliance, reporting, integration
- **quality-compliance**, **reporting**, **interoperability** (HL7 FHIR, DHIS2, Punjab HMIS). _Status: **grilled & documented** (`specs/2026-12-04-easybiz-compliance-reporting-integration-design.md`)._

### Engagement & AI
- **telemedicine**, **patient-portal**, **documents-consent**, **crm**, **ai** (AI last, advisory/human-in-the-loop). _Status: **grilled & documented** (`specs/2026-12-04-easybiz-engagement-ai-design.md`)._

## Relationships (seams)

- **verticals → horizontals**: `pharmacy` (and later retail/restaurant) `require` `sales` + `inventory`; `hospital-opd` references `patient`/`org` Department/`hr` clinician/`scheduling`/`finance` by UUID. Removing a vertical never breaks a horizontal.
- **sell flow**: `sales` Line → `finance` Charge (`billing.charge.requested`) + `inventory` stock-out → finance Invoice (AR) → `payments`; `claims` covers payer portion; `tax-compliance` e-invoices it.
- **buy flow**: `inventory` purchase/goods-receipt → supplier bill → `finance` AP → `payments`.
- **hospital-opd → finance**: emits `hospital.visit.completed` with a *suggested* tariff → mapped to a Charge; finance owns the authoritative bill.
- **hospital-opd → scheduling**: scheduling owns booking mechanics; OPD owns clinical meaning; OPD degrades to free-form datetime when scheduling absent.
- **hospital-opd → laboratory/radiology**: OPD emits order-placed events; results return later.
- **any module → notifications**: request a Message via the `Notifier` capability / `notifications.message.requested`; notifications never subscribes to domain events.
- **party roles**: Customer (sales), Supplier (inventory), Payer (claims) are roles over one Party; `patient` is separate clinical identity, linkable to a Party for billing.
- **EMR**: a cross-module read-model, owned by no module.
