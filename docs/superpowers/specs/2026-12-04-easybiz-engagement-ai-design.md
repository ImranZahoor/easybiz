# easybiz engagement & AI — design (v1)

Dec 4, 2026 · @Imran · grilled design

Patient engagement and assistive AI — **telemedicine**, **patient-portal**, **documents-consent**, **crm**, **ai**. All ride on existing modules. Glossaries in each module dir; AI governance: `ai/docs/adr/0001`.

## 1. telemedicine

A **remote OPD Visit**: adds a **video session** via a pluggable provider adapter, booked through `scheduling`. Clinical record stays in `hospital-opd`. `requires` `hospital-opd` + `scheduling`.

## 2. patient-portal

Patient-facing self-service consuming existing APIs — book (`scheduling`), view results/reports (read-model), prescriptions, pay (`payments`). Introduces **patient login** (Portal account linked to a `patient`) — the "Patient as login user" deferred in OPD v1 arrives here. Owns portal identity/preferences only.

## 3. documents-consent

Generic **document storage + templates + consent/e-signature**, used by any module (consent forms, discharge summaries, uploaded old reports). OCR of old reports is AI-assisted (`ai`).

## 4. crm

Thin outreach over `party`/`customer`/`patient` via `notifications` — Leads, Campaigns, Recalls. Largely deferred (enterprise-tier).

## 5. ai (last)

Assistive layer: reads module data/events, produces **Suggestions** requiring **human approval** (ADR `ai/docs/adr/0001`). Owns no authoritative data; no autonomous clinical decision.
- **First:** WhatsApp **Assistant** (Urdu/Roman Urdu), Urdu voice **Scribe**, claim checker, discharge-summary draft, OCR ingestion, no-show/demand forecasting, billing-leakage detection.
- **Last:** clinical-decision AI (deterioration/sepsis, radiology/pathology image assist) — only after local validation + medical-device-rules check.

## 6. Dependencies

Each references other modules read-only / via events and hard-depends only on the **core kernel** (plus the clinical module it extends, for telemedicine). Removing any never breaks source modules.

## 7. Out of scope for v1

Full patient mobile app parity, marketing automation depth, autonomous AI actions, in-house LLM training, clinical AI before validation.
