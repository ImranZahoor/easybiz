from easybiz.core.contracts import DeliveryResult


class InAppChannel:
    """The in-app channel. The row IS the delivery — `notify()` writes the notif_notification
    row directly; this provider exists so the extension point advertises in-app as available
    (and so later slices can route/mark deliveries uniformly)."""

    key = "in_app"

    def deliver(self, *, target: str, subject: str, body: str, data: dict) -> DeliveryResult:
        return DeliveryResult(ok=True)
