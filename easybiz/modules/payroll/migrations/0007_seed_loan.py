from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults


def seed(apps, schema_editor):
    seed_defaults()  # idempotent; adds the loan marker component + payroll_loan sequence to existing tenants


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0006_loans"),
        ("payroll", "0005_seed_lop_component"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
