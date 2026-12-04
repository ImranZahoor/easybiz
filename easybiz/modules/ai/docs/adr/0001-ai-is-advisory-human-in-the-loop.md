# AI is advisory and human-in-the-loop; it owns no authoritative data

## Status

accepted

## Context & decision

The `ai` module is an assistive layer that reads other modules' data/events and produces **Suggestions** (drafts, flags, forecasts). Every output requires **human approval** to become an action or record in the owning module. AI stores no authoritative source of truth and makes **no autonomous clinical decision**. Non-clinical features (WhatsApp assistant, Urdu voice scribe) ship first; clinical-decision AI (deterioration/sepsis, image assistance) ships last, only after local validation and a medical-device-rules check.

## Considered options

- **AI writes directly to clinical/financial records** — rejected: unsafe clinically, legally exposed, and would make AI a source of truth other modules depend on, breaking self-containment.

## Consequences

- Clinical safety and accountability stay with the clinician; AI accelerates, never decides.
- The module can be removed with no data loss — its outputs only ever entered other modules through human-approved actions.
- Clinical AI is gated behind local validation and regulatory review.
