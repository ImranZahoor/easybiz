from django.db import migrations

# Grant the new tax permissions to payroll_admin for tenants enabled before this slice.
# Idempotent; fresh enables get them from the manifest role block too.


def grant(apps, schema_editor):
    Role = apps.get_model("iam", "Role")
    RolePermission = apps.get_model("iam", "RolePermission")
    role, _ = Role.objects.get_or_create(
        name="payroll_admin", defaults={"description": "Payroll setup and run preparation"}
    )
    for code in ("payroll.tax.read", "payroll.tax.manage"):
        RolePermission.objects.get_or_create(role=role, permission=code)


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0017_seed_statutory"),
        ("iam", "0005_apikey_on_behalf_of_user_apikey_scope_and_more"),
    ]
    operations = [migrations.RunPython(grant, migrations.RunPython.noop)]
