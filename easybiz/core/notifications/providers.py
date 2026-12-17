from easybiz.core.kernel import extensions
from easybiz.core.notifications.channels import EmailChannel, InAppChannel, LogChannel

extensions.register("core.notification_channels", InAppChannel(), "core")
extensions.register("core.notification_channels", EmailChannel(), "core")
extensions.register("core.notification_channels", LogChannel(), "core")
