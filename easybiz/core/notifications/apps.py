from django.apps import AppConfig


class NotificationsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "easybiz.core.notifications"
    label = "notifications"

    def ready(self):
        from importlib import import_module

        # Core apps aren't auto-imported by the kernel; load our kinds/channels/handlers here.
        for sub in ("kinds", "providers", "handlers"):
            try:
                import_module(f"{self.name}.{sub}")
            except ModuleNotFoundError:
                pass
