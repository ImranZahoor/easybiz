from django.db import migrations

# attendance.roster.read_own is granted to HR's employee self-service role so staff can see their
# own shift schedule. Idempotent; fresh enables get it from the manifest too.


def grant(apps, schema_editor):
    Role = apps.get_model("iam", "Role")
    RolePermission = apps.get_model("iam", "RolePermission")
    role, _ = Role.objects.get_or_create(
        name="hr_employee", defaults={"description": "Requests leave for oneself"}
    )
    RolePermission.objects.get_or_create(role=role, permission="attendance.roster.read_own")


class Migration(migrations.Migration):
    dependencies = [
        ("attendance", "0007_overtime"),
        ("iam", "0005_apikey_on_behalf_of_user_apikey_scope_and_more"),
    ]
    operations = [migrations.RunPython(grant, migrations.RunPython.noop)]
