from django.db import migrations


def seed_workflow(apps, schema_editor):
    from easybiz.modules.hr.seed import _seed_approval_workflow

    _seed_approval_workflow()


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0022_employeebankaccount"),
        ("workflow", "0004_workflowstep_fallback_role"),
    ]

    operations = [migrations.RunPython(seed_workflow, migrations.RunPython.noop)]
