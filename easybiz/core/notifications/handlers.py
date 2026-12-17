from easybiz.core.iam.models import UserRole
from easybiz.core.kernel.registry import subscribe
from easybiz.core.notifications.service import notify


@subscribe("core.role.changed")
def notify_role_changed(event):
    """Tell everyone holding a role that its definition changed."""
    role = event["payload"].get("role")
    if not role:
        return
    user_ids = list(UserRole.objects.filter(role__name=role).values_list("user_id", flat=True))
    notify(user_ids, "core.role_changed", {"role": role})
