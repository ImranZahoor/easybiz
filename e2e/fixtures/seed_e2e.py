"""Idempotent fixture seeding for the HR E2E suite.

Run via `uv run python e2e/fixtures/seed_e2e.py` from the repo root. Provisions two throwaway
tenants and the role users the specs log in as. Safe to run repeatedly; never touches acme/winde.

- e2eqa   (e2eqa.localhost)   — stable fixture tenant: hr + timesheets, 4 role users, a
                                manager->report employee chain, one position.
- e2elife (e2elife.localhost) — sacrificial tenant for the disable/remove lifecycle spec.

Credentials are the fixed local-only constants in `roles.ts` (throwaway tenants, dev only).
"""

import os
import pathlib
import sys
from datetime import date

import django

# `uv run python <script>` puts the script dir on sys.path, not the repo root — add it so
# `config.settings` and `easybiz.*` import the same way they do under manage.py.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from django_tenants.utils import schema_context  # noqa: E402

from easybiz.core.iam.models import Role, RolePermission, UserRole  # noqa: E402
from easybiz.core.kernel import lifecycle, provisioning  # noqa: E402
from easybiz.core.kernel import state as module_state  # noqa: E402
from easybiz.core.tenancy.models import Tenant  # noqa: E402
from easybiz.core.users import service as users_service  # noqa: E402

User = get_user_model()

OWNER_PASSWORD = "E2e-owner-pass-1!"
USER_PASSWORD = "E2e-test-pass-1!"

# role key -> (email, [role names]); the HR roles are seeded when hr is enabled on the tenant.
ROLE_USERS = {
    "admin": ("admin@e2eqa.test", ["hr_admin"]),
    "manager": ("manager@e2eqa.test", ["hr_manager"]),
    "employee": ("employee@e2eqa.test", ["hr_employee"]),
    "nobody": ("nobody@e2eqa.test", ["timesheet_user"]),
}


def ensure_tenant(slug: str, modules: tuple[str, ...]) -> Tenant:
    tenant = Tenant.objects.filter(slug=slug).first()
    if tenant is None:
        tenant, _ = provisioning.provision_tenant(
            name=slug.title(),
            slug=slug,
            domain=f"{slug}.localhost",
            owner_email=f"owner@{slug}.test",
            owner_password=OWNER_PASSWORD,
            modules=modules,
        )
        print(f"provisioned {slug}")
    else:
        print(f"{slug} already exists")
    # Re-enable any module the lifecycle spec may have disabled/removed on a prior run, so the
    # suite is re-runnable from any state.
    for module_id in modules:
        if not module_state.is_enabled(tenant, module_id):
            lifecycle.enable_module(tenant, module_id)
            print(f"  re-enabled {module_id} on {slug}")
    return tenant


def ensure_user(email: str, password: str, tenant: Tenant) -> object:
    # create_user makes the user AND an active Membership of the tenant (login requires both);
    # re-running reuses the user and ensures membership. Reset the password to the known value.
    user = users_service.create_user(email=email, tenant=tenant, password=password)
    user.set_password(password)
    user.is_active = True
    user.save()
    return user


def assign_role(user_id, role_name: str) -> None:
    role = Role.objects.filter(name=role_name).first()
    if role is None:
        print(f"  WARN role {role_name!r} missing (module not enabled?)")
        return
    UserRole.objects.get_or_create(user_id=user_id, role=role)


# The HR admin/manager SCREENS depend on core read perms that the HR roles don't grant
# (Employees needs core.org.read for the org-unit column, core.user.read for the linked-user
# dropdown). A real HR admin would also hold these, so grant them via a helper role. (Finding:
# the HR roles alone can't open the Employees screen — it 403s on core.org.read.)
CORE_READS = ["core.org.read", "core.user.read"]


def ensure_core_read_role() -> Role:
    role, _ = Role.objects.get_or_create(name="e2e_core_read", defaults={"description": "E2E: core reads for HR screens"})
    for perm in CORE_READS:
        RolePermission.objects.get_or_create(role=role, permission=perm)
    return role


def seed_e2eqa() -> None:
    tenant = ensure_tenant("e2eqa", ("timesheets", "hr"))
    users = {key: ensure_user(email, USER_PASSWORD, tenant) for key, (email, _roles) in ROLE_USERS.items()}

    with schema_context(tenant.schema_name):
        from easybiz.modules.hr.models import (
            AccrualGrant,
            AccrualRun,
            Employee,
            LeaveBalance,
            LeaveRequest,
            LeaveType,
            Position,
        )

        # Reset leave state each run so the leave specs start clean (approved requests would
        # otherwise overlap and be rejected on re-run).
        AccrualGrant.objects.all().delete()
        AccrualRun.objects.all().delete()
        LeaveBalance.objects.all().delete()
        LeaveRequest.objects.all().delete()

        for key, (_email, roles) in ROLE_USERS.items():
            for role_name in roles:
                assign_role(users[key].id, role_name)

        # Give admin + manager the core reads their HR screens need (employee/nobody don't need them).
        core_read = ensure_core_read_role()
        for key in ("admin", "manager"):
            UserRole.objects.get_or_create(user_id=users[key].id, role=core_read)

        position, _ = Position.objects.get_or_create(
            code="ENG", defaults={"title": "Engineer", "is_active": True}
        )

        manager_emp, _ = Employee.objects.get_or_create(
            employee_no="E2E-MGR",
            defaults=dict(
                first_name="Mandy",
                last_name="Manager",
                email="manager@e2eqa.test",
                user_id=users["manager"].id,
                hire_date=date(2022, 1, 10),
                position=position,
            ),
        )
        ellis_emp, _ = Employee.objects.get_or_create(
            employee_no="E2E-EMP",
            defaults=dict(
                first_name="Ellis",
                last_name="Employee",
                email="employee@e2eqa.test",
                user_id=users["employee"].id,
                manager_id=manager_emp.id,
                hire_date=date(2023, 6, 1),
                position=position,
            ),
        )

        # Give Ellis an annual-leave balance for this year and next, so approvals don't fail on
        # "insufficient balance" (no accrual has run). Both years cover next-month request dates.
        annual = LeaveType.objects.filter(code="annual").first()
        if annual:
            for year in (date.today().year, date.today().year + 1):
                LeaveBalance.objects.update_or_create(
                    employee=ellis_emp, leave_type=annual, year=year, defaults={"balance": "50.00"}
                )
    print("e2eqa seeded: 4 role users, manager->report chain, 1 position, annual balance")


def seed_e2elife() -> None:
    ensure_tenant("e2elife", ("timesheets", "hr"))
    print("e2elife seeded (owner only; sacrificial for the lifecycle spec)")


if __name__ == "__main__":
    seed_e2eqa()
    seed_e2elife()
    print("DONE")
