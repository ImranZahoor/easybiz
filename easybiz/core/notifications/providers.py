from easybiz.core.kernel import extensions
from easybiz.core.notifications.channels import InAppChannel

extensions.register("core.notification_channels", InAppChannel(), "core")
