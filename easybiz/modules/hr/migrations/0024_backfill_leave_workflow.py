from django.db import migrations


def backfill(apps, schema_editor):
    from easybiz.modules.hr.seed import backfill_in_flight

    backfill_in_flight()


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0023_seed_leave_workflow"),
        ("workflow", "0005_alter_approvalrequest_submitted_by"),
    ]

    operations = [migrations.RunPython(backfill, migrations.RunPython.noop)]
