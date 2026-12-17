from uuid import UUID

from easybiz.core.iam.models import UserRole
from easybiz.core.kernel.registry import subscribe
from easybiz.core.notifications.service import notify


@subscribe("core.role.changed")
def notify_role_changed(event):
    """Tell affected users their access changed. The event carries either a specific `user`
    (role assigned/removed) or a `role` (role definition changed → notify its holders)."""
    payload = event["payload"]
    user = payload.get("user")
    if user:
        notify([UUID(user)], "core.role_changed", {})
        return
    role = payload.get("role")
    if not role:
        return
    user_ids = list(UserRole.objects.filter(role__name=role).values_list("user_id", flat=True))
    notify(user_ids, "core.role_changed", {"role": role})
