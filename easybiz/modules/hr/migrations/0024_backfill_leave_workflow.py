from django.db import migrations

from easybiz.modules.hr.seed import backfill_in_flight


def backfill(apps, schema_editor):
    backfill_in_flight()


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0023_seed_leave_workflow"),
        ("workflow", "0005_alter_approvalrequest_submitted_by"),
    ]

    operations = [migrations.RunPython(backfill, migrations.RunPython.noop)]
