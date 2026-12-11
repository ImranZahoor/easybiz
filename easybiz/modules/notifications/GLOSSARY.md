# Notifications

The `notifications` module: generic outbound message delivery for the whole platform. Any module requests a message; this module renders a template, routes it to a channel via a provider adapter, delivers it, and logs the result. It knows nothing of why a message is sent.

## Language

**Message**:
A single rendered communication sent to one recipient on one Channel, with a delivery status (queued / sent / delivered / failed).
_Avoid_: Notification (overloaded with in-app UI), alert

**Channel**:
A delivery medium: SMS, WhatsApp, Email, in-app, or push.
_Avoid_: Medium, transport

**Template**:
A named, variabled message body authored per Channel and per language (Urdu, Roman Urdu, English). Consumers pass a template key + params + language; the module renders.
_Avoid_: Format, layout

**Provider adapter**:
A pluggable integration to an external gateway (a WhatsApp Business API provider, an SMS gateway, an email service), configured per tenant. Swapping providers is configuration, not code.
_Avoid_: Driver, connector, integration (when precision matters)

**Opt-out**:
A recipient's recorded refusal of a Channel; honoured before any send.
_Avoid_: Unsubscribe, block (adjacent but distinct)

**Notifier**:
The capability consumers call (or the `notifications.message.requested` event they emit) to request a Message. The module does not subscribe to consumers' own domain events.
_Avoid_: Sender, dispatcher
