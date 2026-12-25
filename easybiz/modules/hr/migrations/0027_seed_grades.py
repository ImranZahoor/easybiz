from django.db import migrations


def seed(apps, schema_editor):
    # Turn each distinct free-text Position.grade into a Grade row (code preserved verbatim) and
    # repoint positions, so EmployeeInfo.grade returns the same code strings — no behaviour change.
    Position = apps.get_model("hr", "Position")
    Grade = apps.get_model("hr", "Grade")
    positions = Position.objects.exclude(grade__isnull=True).exclude(grade="")
    for code in positions.values_list("grade", flat=True).distinct():
        Grade.objects.get_or_create(code=code, defaults={"name": code, "level": 0})
    by_code = {g.code: g for g in Grade.objects.all()}
    for pos in positions:
        pos.grade_fk = by_code[pos.grade]
        pos.save(update_fields=["grade_fk"])


class Migration(migrations.Migration):
    dependencies = [("hr", "0026_grade_position_grade_fk")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
