# easybiz scheduling — design (v1)

Dec 4, 2026 · @Imran · grilled design

A business-agnostic engine for booking resources over time and running walk-in queues. Consumed by hospital-opd now, telemedicine/theatre/others later. Terms: `easybiz/modules/scheduling/GLOSSARY.md`. Decisions: `easybiz/modules/scheduling/docs/adr/`.

## 1. Scope

**In v1:** Resource + Availability (weekly pattern, slot duration, per-date exceptions) · Slot generation · Booking (staff + online channels; booked/confirmed/cancelled/no-show/completed) · double-booking prevention · configurable overbooking · no-show recording · Queue + Token (waiting/called/serving/done) with kiosk/display API.

No domain nouns in the schema (ADR 0001): a doctor is a Resource UUID, a patient a Subject UUID.

## 2. Entities

- **Resource** — UUID + type tag; the bookable thing.
- **Availability** — per-Resource weekly hours + slot duration + date exceptions.
- **Slot** — generated bookable unit.
- **Booking** — Slot reserved for a Subject on a Resource; status lifecycle; channel (staff/online).
- **Queue / Token** — walk-in waiting line and numbered places with a serving lifecycle.

## 3. Policies

- Double-booking a Resource for a Slot is rejected unless **overbooking** (N over capacity) is configured for that Resource/Slot.
- No-shows are recorded; **no-show prediction / overbooking suggestions are deferred to the `ai` module**.

## 4. Events & seam

**Publishes:** `scheduling.booking.created / confirmed / cancelled / no_show / completed`, `scheduling.token.issued / called / done`.
**Subscribes:** none in v1.

Consumers map their own record to a Booking by UUID. **hospital-opd**: its clinical Appointment references a Booking id when scheduling is enabled, and falls back to its own free-form datetime + double-booking guard when scheduling is absent.

## 5. Dependencies

Hard-depends only on the **core kernel**. `requires: []`, `optional: []` — consumers integrate via events + Booking-ref, not declared deps.

## 6. Out of scope for v1

Kiosk UI (API only), no-show prediction, resource-dependency/room-equipment co-booking, recurring appointment series, cross-resource optimization, public booking-page UI (that is patient-portal consuming this API).
