# AI

The `ai` module: an assistive layer across the platform. It reads module data/events and produces drafts and suggestions a human approves. It owns no authoritative data and makes no autonomous clinical decision (ADR `docs/adr/0001`).

## Language

**Suggestion**:
A machine-produced draft or recommendation (a note, a flag, a forecast) presented for a human to accept, edit, or reject.
_Avoid_: Decision, result (those imply authority the AI does not have)

**Scribe**:
The feature that drafts clinical notes from dictation (Urdu/regional), for the clinician to approve.
_Avoid_: Transcription (one part), dictation (the input)

**Assistant**:
The conversational feature (e.g. WhatsApp, Urdu/Roman Urdu) that books, reschedules, and answers routine questions on a patient's behalf.
_Avoid_: Bot, chatbot

**Human approval**:
The required sign-off turning a Suggestion into an action/record in the owning module.
_Avoid_: Review (weaker), confirmation
