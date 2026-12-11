# Scheduling

The `scheduling` module: a business-agnostic engine for booking resources over time and managing walk-in queues. Consumed by clinical and other modules (OPD now, telemedicine/theatre later); it carries no domain nouns — a "doctor" or "patient" is just a Resource or Subject UUID to it.

## Language

**Resource**:
Anything bookable — referenced by UUID and a type tag (e.g. a doctor, room, or machine). Scheduling never knows what the resource *is*.
_Avoid_: Provider, doctor, asset (those are the consumer's words)

**Subject**:
Who or what a Booking is for, referenced by UUID (e.g. a patient). Opaque to scheduling.
_Avoid_: Patient, customer, client

**Availability**:
A Resource's bookable pattern — weekly working hours + slot duration, plus per-date exceptions (leave, holiday, blocked).
_Avoid_: Roster, shift (HR concepts)

**Slot**:
A single bookable time unit generated from a Resource's Availability.
_Avoid_: Appointment (a slot is time, not the intent)

**Booking**:
A reserved Slot for a Subject on a Resource, with a lifecycle: booked / confirmed / cancelled / no-show / completed. Double-booking a Resource for a Slot is prevented unless overbooking is configured.
_Avoid_: Appointment (that is the consumer's clinical concept that *references* a Booking), reservation

**Queue**:
An ordered waiting line (e.g. per Resource per day) for walk-in flow.
_Avoid_: List, line

**Token**:
A numbered place in a Queue with a lifecycle (waiting / called / serving / done), drivable by a self-check-in kiosk and shown on a waiting-room display.
_Avoid_: Ticket, number
