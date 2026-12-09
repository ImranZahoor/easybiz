import uuid

from django.db import models


class OrgUnit(models.Model):
    """A tenant org-tree node (division/team/location) with an optional manager."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    manager_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class OrgUnitMember(models.Model):
    """A user's single primary org unit (one unit per user for v1)."""

    org_unit = models.ForeignKey(OrgUnit, on_delete=models.CASCADE, related_name="members")
    user_id = models.UUIDField(unique=True)
