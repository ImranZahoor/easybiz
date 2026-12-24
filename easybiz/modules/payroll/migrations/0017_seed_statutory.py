from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults, seed_statutory


def seed(apps, schema_editor):
    # idempotent; adds the statutory marker components + provisional PK tax year and EOBI/PF schemes
    seed_defaults(component_model=apps.get_model("payroll", "PayComponent"))
    seed_statutory(
        apps.get_model("payroll", "TaxRuleSet"),
        apps.get_model("payroll", "TaxSlab"),
        apps.get_model("payroll", "StatutoryScheme"),
    )


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0016_payslipline_taxable"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
