from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults


def seed(apps, schema_editor):
    seed_defaults(component_model=apps.get_model("payroll", "PayComponent"))


class Migration(migrations.Migration):

    dependencies = [
        ("payroll", "0021_seed_piecework_marker"),
    ]

    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
