from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [("hr", "0027_seed_grades")]
    operations = [
        migrations.RemoveField(model_name="position", name="grade"),
        migrations.RenameField(model_name="position", old_name="grade_fk", new_name="grade"),
    ]
