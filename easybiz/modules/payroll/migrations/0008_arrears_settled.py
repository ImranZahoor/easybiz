from django.db import migrations, models

from easybiz.modules.payroll.engine import entitlement_of
from easybiz.modules.payroll.enums import PayslipStatus
from easybiz.modules.payroll.models import Payslip


def backfill(apps, schema_editor):
    # Mark every already-PAID payslip as settled at its current entitlement, so changes back-dated
    # before this feature shipped (already handled manually) don't surface as surprise arrears.
    for payslip in Payslip.objects.filter(status=PayslipStatus.PAID.value):
        payslip.settled_entitlement = entitlement_of(payslip)
        payslip.save(update_fields=["settled_entitlement"])


class Migration(migrations.Migration):
    dependencies = [
        ("payroll", "0007_seed_loan"),
    ]
    operations = [
        migrations.AddField(
            model_name="payslip",
            name="settled_entitlement",
            field=models.DecimalField(blank=True, decimal_places=4, max_digits=19, null=True),
        ),
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]
