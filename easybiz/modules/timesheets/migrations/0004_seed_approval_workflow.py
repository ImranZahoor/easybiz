from django.db import migrations


def seed_workflow(apps, schema_editor):
    from easybiz.modules.timesheets.seed import seed_defaults

    seed_defaults()


class Migration(migrations.Migration):
    dependencies = [
        ("timesheets", "0003_entry_reviewed_at_entry_submitted_at"),
        ("workflow", "0003_alter_approvalrequest_status_and_more"),
    ]

    operations = [migrations.RunPython(seed_workflow, migrations.RunPython.noop)]
