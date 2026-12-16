from django.db import migrations

# hr.config.read is also declared in the manifest (seeded on enable); core.* reads cannot be —
# the manifest validator forbids a role referencing permissions the module does not declare — so
# this migration is their only source. Idempotent; applies to existing and freshly enabled tenants.
ROLE_PERMS = {
    "hr_admin": ["hr.config.read", "core.org.read", "core.user.read"],
    "hr_manager": ["hr.config.read", "core.org.read", "core.user.read"],
    "hr_employee": ["hr.config.read"],
}


def grant(apps, schema_editor):
    Role = apps.get_model("iam", "Role")
    RolePermission = apps.get_model("iam", "RolePermission")
    for role_name, perms in ROLE_PERMS.items():
        role, _ = Role.objects.get_or_create(name=role_name)
        for perm in perms:
            RolePermission.objects.get_or_create(role=role, permission=perm)


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0018_accrualrun"),
        ("iam", "0005_apikey_on_behalf_of_user_apikey_scope_and_more"),
    ]
    operations = [migrations.RunPython(grant, migrations.RunPython.noop)]
