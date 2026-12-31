import uuid

from django.db import models


class Item(models.Model):
    """A shared item/product master — identity + classification used by tax (HS code / tax category),
    stock (quantities/valuation) and POS (barcode/price). Modules extend it by UUID; never FK'd."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    unit = models.CharField(max_length=20, default="piece")  # unit of measure
    hs_code = models.CharField(max_length=20, blank=True, default="")  # FBR HS classification
    tax_category = models.CharField(max_length=40, blank=True, default="")  # drives the tax rule
    sale_type = models.CharField(max_length=40, blank=True, default="")  # FBR sale type
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "items_item"
