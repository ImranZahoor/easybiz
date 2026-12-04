# Hospital stays clinical; finance, payments, and scheduling are separate generic modules

## Status

accepted

## Context & decision

The hospital module covers outpatient clinical operations (patients, appointments, visits, clinical records). Billing/accounts/AR, payment collection, and scheduling (availability, slots, resource double-booking) are **not** built into hospital — they are being built as separate, business-agnostic modules that any vertical can reuse. Hospital owns only the *clinical meaning* of an appointment (which patient, which doctor, why); a future generic scheduler owns the *mechanics*; a future finance/payments module owns money and AR.

Because those generic modules do not exist yet and hospital must remain self-contained (installable/removable without breaking others, invariant I1/I5), hospital v1 is built **clinically complete but financially thin**: it ships functional with the generic modules absent, and exposes the integration points as **domain events** (e.g. `hospital.visit.completed`, `hospital.appointment.booked`) rather than hard dependencies or cross-module foreign keys. Real integration is wired when each generic module lands.

## Considered options

- **Build minimal charges/payments inside hospital** — rejected: every vertical would reinvent money-handling, and it couples hospital to accounting concerns that belong to the platform.
- **Platform-first (build scheduling + finance/payments before hospital)** — rejected: blocks a shippable clinical module on a large platform build and forces us to guess the generic modules' contracts without a real consumer.

## Consequences

- Hospital holds no AR/ledger/payment state; downstream modules subscribe to its events to do billing.
- The generic scheduling and finance/payments contracts will be designed later, informed by hospital as their first real consumer.
- Hospital must degrade gracefully when the generic modules are not enabled (events published to no subscribers is a valid state).
