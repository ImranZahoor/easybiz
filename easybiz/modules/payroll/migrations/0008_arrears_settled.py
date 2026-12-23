from decimal import Decimal

from django.db import migrations, models


def backfill(apps, schema_editor):
    # Mark every already-PAID payslip as settled at its current entitlement, so changes back-dated
    # before this feature shipped (already handled manually) don't surface as surprise arrears.
    # Computed inline against the HISTORICAL models — never the live `engine.entitlement_of`, which
    # later slices evolved to read columns/markers that don't exist at this migration (deferrable,
    # carryforward, clawback). At 0008 the entitlement is earnings − deductions, excluding the
    # loan/arrears markers.
    Payslip = apps.get_model("payroll", "Payslip")
    for payslip in Payslip.objects.filter(status="paid"):
        total = Decimal(0)
        for line in payslip.lines.all():
            if line.component_code in ("loan", "arrears"):
                continue
            total += line.amount if line.kind == "earning" else -line.amount
        payslip.settled_entitlement = total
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
