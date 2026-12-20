# easybiz specialty packs — design (pattern)

Dec 4, 2026 · @Imran · grilled design

Specialty packs (dental, dialysis, maternity, eye, physio, vaccination, oncology, NICU, cardiac, mental-health) are **not** standalone systems. Each is a **thin clinical extension** over an existing encounter, built on demand. This doc defines the shared pattern; individual packs get their own module + glossary when actually built.

## 1. Pattern

A specialty pack adds **specialty-specific data/forms/workflow to a Visit (OPD) or Admission (inpatient)** — e.g. a dental chart, an antenatal record, growth charts, a dialysis session sheet. It:
- references the clinical encounter (Visit/Admission), `patient`, and clinician (`hr` Employee) by UUID;
- `requires` the clinical module it extends (`hospital-opd` and/or `inpatient`);
- adds **no new encounter type** and **no commerce** (billing flows through the normal Charge path);
- is independently installable/removable without breaking the clinical module (ADR `docs/adr/0001` vertical-over-horizontal pattern).

## 2. Shared "treatment course / session series"

Dialysis, chemotherapy, physio, and vaccination share a recurring shape: a **course** (plan) with repeated **sessions** over time. A lightweight shared **treatment-course** concept is provided for these packs to reuse (session scheduling via `scheduling`), rather than each reinventing it. Detail deferred to first build.

## 3. Status

All packs deferred / build-per-demand. When a pack is built: create `easybiz/modules/<pack>/` with its own `GLOSSARY.md`, grill its specialty-specific fields/workflow, and follow this pattern.
