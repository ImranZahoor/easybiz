from datetime import date

from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone
from django_tenants.utils import get_tenant_model, tenant_context

from easybiz.core.iam import service as iam
from easybiz.core.items import service as items
from easybiz.core.kernel import state
from easybiz.core.parties import service as parties
from easybiz.core.users import service as users
from easybiz.modules.accounting import commands
from easybiz.modules.accounting.models import Company

PASSWORD = "change-me-now"

# Sample shared masters so the Parties/Items screens aren't empty either.
PARTIES = [
    dict(code="C-ACME", name="Acme Retail", is_customer=True),
    dict(code="C-BETA", name="Beta Stores", is_customer=True),
    dict(code="S-NILE", name="Nile Supplies", is_supplier=True),
]
ITEMS = [
    dict(code="WIDGET", name="Widget", unit="piece", hs_code="8479", tax_category="standard"),
    dict(code="GADGET", name="Gadget", unit="piece", hs_code="8543", tax_category="standard"),
    dict(code="SERVICE", name="Consulting hour", unit="hour", tax_category="services"),
]


def _user(tenant, email, roles):
    user = users.create_user(email, tenant, password=PASSWORD)
    iam.set_user_roles(user.id, roles)
    return user


def _post_journal(company_id, on, lines, memo, creator, approver, poster):
    entry = commands.create_journal(company_id, on, lines, memo=memo, actor_id=creator)
    commands.submit_journal(entry.id, actor_id=creator)
    commands.approve_journal(entry.id, actor_id=approver)
    commands.post_journal(entry.id, actor_id=poster)
    return entry


def seed_demo(tenant, stdout=None) -> bool:
    """Idempotent demo accounting: a company + starter chart, an open current-year period, sample
    parties/items, a posted journal and a draft one, and three users for the SoD lifecycle.
    Returns False (and does nothing) if already seeded."""
    with tenant_context(tenant):
        if Company.objects.filter(code="MAIN").exists():
            return False
        admin = _user(tenant, f"acc.admin@{tenant.slug}.test", ["accounting_admin"])
        approver = _user(tenant, f"acc.approver@{tenant.slug}.test", ["accounting_admin"])
        poster = _user(tenant, f"acc.poster@{tenant.slug}.test", ["accounting_admin"])

        company = commands.create_company("MAIN", f"{tenant.name} (Main)", actor_id=admin.id)
        year = timezone.now().year
        commands.create_period(company.id, year, date(year, 1, 1), date(year, 12, 31), actor_id=admin.id)
        on = date(year, 1, 2)

        for spec in PARTIES:
            parties.create_party(**spec, actor_id=admin.id)
        for spec in ITEMS:
            items.create_item(spec["code"], spec["name"], unit=spec["unit"], hs_code=spec.get("hs_code", ""),
                              tax_category=spec.get("tax_category", ""), actor_id=admin.id)

        # A fully-posted journal so Trial Balance / GL / P&L / Balance Sheet have data.
        _post_journal(
            company.id, on,
            [{"account_code": "5000", "debit": "120000"}, {"account_code": "2000", "credit": "120000"}],
            "Accrue January salaries", admin.id, approver.id, poster.id)
        _post_journal(
            company.id, on,
            [{"account_code": "5100", "debit": "18000"}, {"account_code": "2200", "credit": "18000"}],
            "Accrue employer contributions", admin.id, approver.id, poster.id)
        # A journal left awaiting approval, to show the review lifecycle.
        draft = commands.create_journal(
            company.id, on,
            [{"account_code": "5000", "debit": "40000"},
             {"account_code": "2100", "credit": "10000"}, {"account_code": "2000", "credit": "30000"}],
            memo="February salary accrual (pending)", actor_id=admin.id)
        commands.submit_journal(draft.id, actor_id=admin.id)
    if stdout:
        stdout.write(f"seeded accounting demo for {tenant.slug}")
    return True


class Command(BaseCommand):
    """Seed a tenant with demo accounting data (idempotent)."""

    def add_arguments(self, parser) -> None:
        parser.add_argument("slug")

    def handle(self, *args, **options) -> None:
        tenant = get_tenant_model().objects.filter(slug=options["slug"]).first()
        if tenant is None:
            raise CommandError(f"no tenant with slug {options['slug']!r}")
        if not state.is_enabled(tenant, "accounting"):
            raise CommandError(f"accounting is not enabled for {options['slug']!r}")
        created = seed_demo(tenant, self.stdout)
        if not created:
            self.stdout.write(f"accounting demo already present for {options['slug']}")
