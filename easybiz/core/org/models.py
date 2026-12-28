import uuid

from django.db import models


ORG_UNIT_KINDS = ("company", "division", "department", "team")


class OrgUnit(models.Model):
    """A tenant org-tree node with a kind (company/division/department/team) and optional manager."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=200)
    kind = models.CharField(
        max_length=20, choices=[(k, k) for k in ORG_UNIT_KINDS], default="department"
    )
    parent = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.PROTECT, related_name="children"
    )
    manager_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class OrgUnitMember(models.Model):
    """A user's single primary org unit (one unit per user for v1)."""

    org_unit = models.ForeignKey(OrgUnit, on_delete=models.CASCADE, related_name="members")
    user_id = models.UUIDField(unique=True)
