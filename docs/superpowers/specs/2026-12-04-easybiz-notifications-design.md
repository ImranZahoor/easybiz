# easybiz notifications — design (v1)

Dec 4, 2026 · @Imran · grilled design

Generic outbound message delivery for the whole platform. Terms: `easybiz/modules/notifications/GLOSSARY.md`. Decisions: `easybiz/modules/notifications/docs/adr/`.

## 1. Scope

**In v1:** request-based send (capability + generic event) · channels SMS, WhatsApp, Email, **in-app, push** · named templates per channel per language (Urdu / Roman Urdu / English) · pluggable per-tenant provider adapters · delivery log with status · retry on transient failure · per-channel opt-out/consent.

## 2. Trigger model (ADR 0001)

Consumers call the **`Notifier`** capability or emit `notifications.message.requested` (recipient, channel, template key, params, language). Notifications does **not** subscribe to consumers' domain events — the "when to notify" decision stays with the consumer.

## 3. Entities

- **Template** — named, variabled, per-channel, per-language body.
- **Provider adapter** — per-tenant gateway config (WhatsApp BSP, SMS gateway, email, push service).
- **Message** — one rendered send to one recipient on one channel, with status queued/sent/delivered/failed and retry count.
- **Opt-out** — recipient refusal per channel, enforced before send.

## 4. Events

**Publishes:** `notifications.message.sent / delivered / failed`.
**Subscribes:** `notifications.message.requested` (the generic request event).

## 5. Dependencies

Hard-depends only on the **core kernel**. `requires: []`, `optional: []`.

## 6. Out of scope for v1

Conversational WhatsApp assistant (AI/portal), general inbound-reply handling, campaign/bulk-marketing tooling, a domain-event→message rules engine (consumers map for now).
