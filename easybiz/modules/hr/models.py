import uuid

from django.db import models


class Position(models.Model):
    """A job position/title an employee can be assigned to; code, if set, is unique."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=30, unique=True, null=True, blank=True)
    title = models.CharField(max_length=200)
    grade = models.CharField(max_length=50, null=True, blank=True)
    description = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
