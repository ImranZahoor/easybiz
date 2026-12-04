# easybiz HMS — packaging & build-order roadmap

Dec 4, 2026 · @Imran

How the grilled modules (see `GLOSSARY-MAP.md` and `docs/superpowers/specs/2026-12-04-easybiz-*`) map onto sellable packages, and the order to build them. Packaging mirrors the Feature Catalogue; build order follows real module dependencies, so a buyer can grow Clinic → Hospital → Enterprise without migrating.

## 1. Packages → modules

| Package | Buyer | Modules switched on |
|---|---|---|
| **Core** (always on) | Everyone | core kernel · `org` · `party` · `patient` · `finance` · `payments` · `reporting` · `notifications` |
| **Clinic** | Solo/group practice | + `scheduling` · `hospital-opd` |
| **Clinic add-ons** | Practices with services | + `inventory` · `sales` · `pharmacy` · `laboratory` · `telemedicine` · specialty packs |
| **Hospital** | Mid-size hospital | + `inpatient` · `emergency` · `theatre` · `radiology` · `claims` |
| **Enterprise** | Large hospital / chain | + `icu` · `blood-bank` · `hr` · `payroll` · `assets` · `quality-compliance` · `interoperability` |
| **Add-ons** | Any | `tax-compliance` (FBR) · Sehat via `claims` · `patient-portal` · `documents-consent` · `crm` · `ai` |

## 2. Build order (dependency-driven)

The catalogue's build order is right commercially; the one adjustment is to **front-load the shared horizontals**, because the verticals can't ship without them.

**Phase 0 — Foundation (horizontals).** `org`, `party`, `patient`, `finance` + `payments`, `notifications`, `scheduling`. Rationale: every vertical references these; building them first means OPD and everything after is assembly, not invention. (`core` kernel already exists.)

**Phase 1 — Clinic MVP (the first sellable product).** `hospital-opd` end-to-end on the Phase-0 foundation. Deliverable: register → book (scheduling) → consult (OPD) → bill (finance) → remind (notifications). Shortest sales cycle, earliest feedback. Ship Urdu + WhatsApp from here.

**Phase 2 — Commerce verticals.** `inventory` + `sales` (incl. service Items), then `pharmacy`, `laboratory`, `radiology`. Add `tax-compliance` (optional FBR) and `claims` (panel/Sehat) for billing depth. Deliverable: dispensing, lab/imaging orders→results, panel billing.

**Phase 3 — Hospital tier.** `inpatient`, `emergency`, `theatre` (reusing `scheduling` for beds/OT), `blood-bank`. Deliverable: admissions, ER/triage, surgery — covers the Punjab-mandate module set.

**Phase 4 — Enterprise / ERP.** `hr`, `payroll`, `assets`, `icu`, `quality-compliance`, `interoperability` (FHIR/DHIS2/Commission). Deliverable: back-office + regulatory links + multi-tier reporting.

**Phase 5 — Engagement.** `telemedicine`, `patient-portal` (patient logins arrive here), `documents-consent`, `crm`.

**Phase 6 — AI (last).** `ai`: start WhatsApp assistant + Urdu voice scribe + claim checker; defer clinical-decision AI until locally validated and device-rules checked (ADR `ai/docs/adr/0001`).

## 3. Why this order holds

- Horizontals before verticals (program ADR `docs/adr/0001`): no vertical waits on an unbuilt dependency.
- Each phase is independently shippable and sellable (Core/Clinic are revenue before Hospital exists).
- Self-containment means a later phase never forces a rewrite of an earlier one — only new modules switched on per tenant.
- Pakistan timing: 2D barcode (pharmacy, Phase 2), FBR e-invoicing (optional, Phase 2), Punjab HMIS link (Phase 3–4) land where their prerequisite modules do.

## 4. Open sequencing questions (decide at phase start)

- Per-phase depth of the deferred items (patient-merge, analyser interface, drug-interaction DB, packages/bundling) — pull into a phase when a customer needs it.
- Whether `tax-compliance`/`claims` ship in Phase 2 or wait for first panel/insurance customer.
