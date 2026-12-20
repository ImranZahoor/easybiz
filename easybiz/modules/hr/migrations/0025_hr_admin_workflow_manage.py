from django.db import migrations

# core.workflow.manage cannot be declared in the hr manifest — the manifest validator forbids a
# role referencing a permission the module does not own — so this migration is its only source.
# Lets hr_admin manage approval workflow definitions. Idempotent; applies to existing and fresh tenants.


def grant(apps, schema_editor):
    Role = apps.get_model("iam", "Role")
    RolePermission = apps.get_model("iam", "RolePermission")
    role, _ = Role.objects.get_or_create(
        name="hr_admin", defaults={"description": "Full HR administration"}
    )
    RolePermission.objects.get_or_create(role=role, permission="core.workflow.manage")


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0024_backfill_leave_workflow"),
        ("iam", "0005_apikey_on_behalf_of_user_apikey_scope_and_more"),
    ]
    operations = [migrations.RunPython(grant, migrations.RunPython.noop)]
