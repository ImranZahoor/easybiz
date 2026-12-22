from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults


def seed(apps, schema_editor):
    seed_defaults()  # idempotent; adds the arrears marker to tenants enabled before this slice


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0008_arrears_settled"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
