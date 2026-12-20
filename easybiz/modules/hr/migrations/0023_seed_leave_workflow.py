from django.db import migrations

from easybiz.modules.hr.seed import seed_approval_workflow


def seed_workflow(apps, schema_editor):
    seed_approval_workflow()


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0022_employeebankaccount"),
        ("workflow", "0004_workflowstep_fallback_role"),
    ]

    operations = [migrations.RunPython(seed_workflow, migrations.RunPython.noop)]
