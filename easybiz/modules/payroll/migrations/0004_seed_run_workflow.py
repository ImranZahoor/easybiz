from django.db import migrations

from easybiz.modules.payroll.seed import seed_defaults


def seed(apps, schema_editor):
    # historical PayComponent: never INSERT a column a later migration adds
    seed_defaults(component_model=apps.get_model("payroll", "PayComponent"))


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0003_payslip_read_own_grant"),
        ("workflow", "0005_alter_approvalrequest_submitted_by"),
    ]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
