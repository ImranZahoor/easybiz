from django.db import migrations

from easybiz.modules.attendance.seed import seed_defaults


def seed(apps, schema_editor):
    seed_defaults()


class Migration(migrations.Migration):
    dependencies = [
        ("attendance", "0005_regularization"),
        ("workflow", "0004_workflowstep_fallback_role"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
