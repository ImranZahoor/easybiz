from django.db import migrations

# payroll.payslip.read_own is a payroll permission granted to HR's employee self-service role, a
# cross-module grant the manifest validator forbids in a role block — so this migration is its
# only source. Lets every employee view their own payslips. Idempotent; fresh and existing tenants.


def grant(apps, schema_editor):
    Role = apps.get_model("iam", "Role")
    RolePermission = apps.get_model("iam", "RolePermission")
    role, _ = Role.objects.get_or_create(
        name="hr_employee", defaults={"description": "Requests leave for oneself"}
    )
    RolePermission.objects.get_or_create(role=role, permission="payroll.payslip.read_own")


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0002_run_lifecycle"),
        ("iam", "0005_apikey_on_behalf_of_user_apikey_scope_and_more"),
    ]
    operations = [migrations.RunPython(grant, migrations.RunPython.noop)]
