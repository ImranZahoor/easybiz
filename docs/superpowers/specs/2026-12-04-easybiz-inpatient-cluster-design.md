# easybiz inpatient cluster — design (v1)

Dec 4, 2026 · @Imran · grilled design

Clinical-workflow modules for admitted care — **inpatient**, **emergency**, **theatre**, **icu**. They reuse `scheduling` (beds/OT are Resources), `inventory` (consumables/implants), and `finance` (charges). Each owns its own clinical slice (ADR `hospital/docs/adr/0002`). Glossaries in each module dir.

## 1. inpatient

- Owns the **Admission** encounter (Admit → Transfer → Discharge).
- **Bed/ward allocation via `scheduling`** (bed = Resource; Admission occupies it) — no bespoke bed engine.
- Nursing v1: nursing notes, **MAR**, vitals rounds, **handover**, task assignment. Deferred: EWS, fall/pressure-injury risk, diet/kitchen.
- Discharge summary = inpatient draft (AI-assist later). Birth/death certificates → `documents`/compliance.

## 2. emergency

- **ER registration** (minimal/unidentified patient, completed later) → **triage** → bed/bay allocation (`scheduling`).
- **MLC register** in v1 (medico-legal). Ambulance deferred to logistics.
- May convert to an `inpatient` Admission.

## 3. theatre

- **OT booking via `scheduling`** resources + **operation note + anaesthesia record + surgical safety checklist**.
- Implants/consumables via `inventory`; charges via `finance`. CSSD (sterile supply) deferred.

## 4. icu

- Thin extension over an Admission adding the **critical-care chart** (frequent vitals, fluid balance, ventilator). Deterioration/sepsis warnings → `ai` (deferred).

## 5. Billing & dependencies

All accrue charges to `finance` through the universal **Charge** path (bed, procedure, consumables). **Surgery/maternity packages** (bundled pricing) deferred. Each module references `patient`, the treating clinician (`hr` Employee), and `org` Departments by UUID and `requires` `scheduling` (inpatient/emergency/theatre) / `inpatient` (icu); none break the generics when removed.

## 6. Out of scope for v1

EWS/risk assessments, diet/kitchen, ambulance, CSSD, bedside barcode med-check, bundled packages, birth/death certificates, in-module deterioration prediction.
