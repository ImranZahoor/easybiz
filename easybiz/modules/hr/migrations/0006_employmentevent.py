import django.db.models.deletion
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hr', '0005_contract'),
    ]

    operations = [
        migrations.CreateModel(
            name='EmploymentEvent',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('kind', models.CharField(choices=[('hired', 'Hired'), ('transferred', 'Transferred'), ('promoted', 'Promoted'), ('status_changed', 'Status_Changed'), ('terminated', 'Terminated')], max_length=20)),
                ('effective_date', models.DateField()),
                ('from_value', models.CharField(blank=True, default='', max_length=200)),
                ('to_value', models.CharField(blank=True, default='', max_length=200)),
                ('note', models.CharField(blank=True, default='', max_length=300)),
                ('actor_id', models.UUIDField(blank=True, null=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('employee', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='history', to='hr.employee')),
            ],
        ),
    ]
