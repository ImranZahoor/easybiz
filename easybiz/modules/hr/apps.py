from django.apps import AppConfig


class HrConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "easybiz.modules.hr"
    label = "hr"

    def ready(self):
        from easybiz.modules.hr import datasets, reports

        datasets.register()
        reports.register()
