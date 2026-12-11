# Notifications is request-based, not coupled to every module's domain events

## Status

accepted

## Context & decision

Consumers trigger a Message by calling the **`Notifier` capability** or emitting a single generic `notifications.message.requested` event (recipient, channel, template key, params, language). Notifications **does not subscribe to each module's domain events** (e.g. `hospital.followup.due`). The mapping from a domain happening to a message lives in the consumer (or a later rules layer), not here.

## Considered options

- **Notifications subscribes to domain events across modules** — rejected: it would have to know every module's event names and payloads, re-coupling a generic module to every domain and breaking its independence when modules are added/removed.

## Consequences

- Notifications stays domain-agnostic and reusable; adding a new consumer needs no change here.
- The "when to notify" logic is owned by whoever has the domain context.
- A future rules/automation layer can translate domain events into notify requests without changing this module's contract.
