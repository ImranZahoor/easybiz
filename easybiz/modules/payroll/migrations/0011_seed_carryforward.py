from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults


def seed(apps, schema_editor):
    # idempotent; adds the carry-forward marker to tenants enabled before this slice
    seed_defaults(component_model=apps.get_model("payroll", "PayComponent"))


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0010_min_net_floor"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
