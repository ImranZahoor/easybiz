# Scheduling is domain-agnostic: resources and subjects, never patients and doctors

## Status

accepted

## Context & decision

The scheduling module models **Resource**, **Availability**, **Slot**, **Booking**, **Queue**, and **Token** with **no domain nouns** in its schema — a doctor is a Resource UUID, a patient is a Subject UUID, both opaque. The clinical (or any other) meaning of a booking lives in the consuming module, which maps its own record to a Booking by UUID.

## Considered options

- **Model appointments as patient↔doctor directly in scheduling** — rejected: it would weld scheduling to healthcare and prevent reuse for rooms, equipment, telemedicine, or non-clinical verticals, duplicating the engine per domain.

## Consequences

- Scheduling is reusable across every vertical; consumers hold the semantics.
- A consumer (e.g. hospital-opd) references a Booking id and degrades to its own minimal datetime handling when scheduling is not enabled.
- Reporting that needs domain context must join scheduling data with the consumer's by UUID.
