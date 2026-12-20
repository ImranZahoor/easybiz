from django.db import migrations

from easybiz.modules.timesheets.seed import seed_defaults


def seed_workflow(apps, schema_editor):
    seed_defaults()


class Migration(migrations.Migration):
    dependencies = [
        ("timesheets", "0003_entry_reviewed_at_entry_submitted_at"),
        ("workflow", "0004_workflowstep_fallback_role"),
    ]

    operations = [migrations.RunPython(seed_workflow, migrations.RunPython.noop)]
