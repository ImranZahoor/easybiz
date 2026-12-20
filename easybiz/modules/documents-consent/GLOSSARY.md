# Documents & Consent

The `documents-consent` module: generic document storage, templates, and consent/e-signature, usable by any module (consent forms, discharge summaries, uploaded reports).

## Language

**Document**:
A stored file or generated artifact attached to a subject (patient, visit, …) by any module.
_Avoid_: File (storage detail), attachment

**Consent**:
A recorded, signed agreement by a patient/guardian to a procedure or data use, from a Template.
_Avoid_: Agreement, authorisation (ambiguous)

**E-signature**:
A captured electronic signature binding a person to a Document/Consent.
_Avoid_: Sign-off, digital signature (crypto-specific)
