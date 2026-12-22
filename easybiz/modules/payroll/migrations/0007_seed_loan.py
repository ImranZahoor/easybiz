from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults


def seed(apps, schema_editor):
    # historical PayComponent: never INSERT a column a later migration adds
    seed_defaults(component_model=apps.get_model("payroll", "PayComponent"))


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0006_loans"),
        ("payroll", "0005_seed_lop_component"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
