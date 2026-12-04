# The longitudinal patient record (EMR) is a cross-module read-model, not a module

## Status

accepted

## Context & decision

A patient's "medical record" spans many clinical modules: consultation notes (hospital-opd), lab results (laboratory), dispensing (pharmacy), nursing notes (inpatient), and more. We decided **not** to build a single module that owns a master EMR. Instead **each clinical module owns its own clinical data**, and a patient's unified longitudinal record/timeline is a **read-model** assembled across modules via their queries/events. The OPD module owns only its own consultation data (vitals, notes, diagnosis, e-prescription, orders placed).

## Considered options

- **A master EMR module every clinical module writes into** — rejected: it becomes a god-module every other module hard-depends on, breaking self-containment (invariant I1) and making modules un-removable.

## Consequences

- No module may store another clinical module's data; the "whole record" view is built by reading across modules and is itself a later, separately-grilled concern.
- Each clinical module stays independently installable/removable; the timeline simply shows fewer sources when a module is absent.
