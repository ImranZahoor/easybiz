from django.apps import AppConfig


class AccountingConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "easybiz.modules.accounting"
    label = "accounting"

    def ready(self):
        from easybiz.modules.accounting import reports

        reports.register()
