from decimal import Decimal

from django.db import migrations


def bump_eobi_base(apps, schema_editor):
    """Correct the provisional EOBI base to the 2025-26 minimum wage (Rs 40,000). Only touches the
    still-provisional Rs 37,000 rows; a tenant that already edited the figure is left alone."""
    StatutoryScheme = apps.get_model("payroll", "StatutoryScheme")
    StatutoryScheme.objects.filter(code="eobi", base_amount=Decimal("37000")).update(base_amount=Decimal("40000"))


class Migration(migrations.Migration):

    dependencies = [
        ("payroll", "0019_statutory_unique"),
    ]

    operations = [
        migrations.RunPython(bump_eobi_base, migrations.RunPython.noop),
    ]
