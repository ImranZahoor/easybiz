from django.apps import AppConfig


class PayrollConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "easybiz.modules.payroll"
    label = "payroll"

    def ready(self):
        from easybiz.modules.payroll import datasets, documents, reports

        documents.register()
        datasets.register()
        reports.register()
