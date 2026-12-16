from django.db import migrations

# hr.config.read is also declared in the manifest (seeded on enable); core.* reads cannot be —
# the manifest validator forbids a role referencing permissions the module does not declare — so
# this migration is their only source. Idempotent; applies to existing and freshly enabled tenants.
# (role, description, perms). The description matches the manifest — on a fresh enable this
# migration runs before the role seeder, so it creates the roles and must give them descriptions.
ROLE_PERMS = {
    "hr_admin": ("Full HR administration", ["hr.config.read", "core.org.read", "core.user.read"]),
    "hr_manager": ("Views employees and manages leave approvals", ["hr.config.read", "core.org.read", "core.user.read"]),
    "hr_employee": ("Requests leave for oneself", ["hr.config.read"]),
}


def grant(apps, schema_editor):
    Role = apps.get_model("iam", "Role")
    RolePermission = apps.get_model("iam", "RolePermission")
    for role_name, (description, perms) in ROLE_PERMS.items():
        role, _ = Role.objects.get_or_create(name=role_name, defaults={"description": description})
        for perm in perms:
            RolePermission.objects.get_or_create(role=role, permission=perm)
    # Preserve config access for any (custom) role that held hr.employee.read before this tightening,
    # so an existing directory-viewer role doesn't lose leave-type/calendar/custom-field reads.
    reader_ids = list(RolePermission.objects.filter(permission="hr.employee.read").values_list("role_id", flat=True))
    for role in Role.objects.filter(id__in=reader_ids):
        RolePermission.objects.get_or_create(role=role, permission="hr.config.read")


class Migration(migrations.Migration):
    dependencies = [
        ("hr", "0018_accrualrun"),
        ("iam", "0005_apikey_on_behalf_of_user_apikey_scope_and_more"),
    ]
    operations = [migrations.RunPython(grant, migrations.RunPython.noop)]
