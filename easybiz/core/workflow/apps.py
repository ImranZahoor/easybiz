from django.apps import AppConfig


class WorkflowConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "easybiz.core.workflow"
    label = "workflow"

    def ready(self):
        from importlib import import_module

        try:
            import_module(f"{self.name}.kinds")
        except ModuleNotFoundError:
            pass
