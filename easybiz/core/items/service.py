from __future__ import annotations

from uuid import UUID

from django.db import IntegrityError

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.core.items.models import Item


class ItemError(DomainError):
    """An invalid item operation (maps to its HTTP status)."""


def list_items() -> list[Item]:
    return list(Item.objects.order_by("code"))


def get_item(item_id: UUID) -> Item:
    item = Item.objects.filter(id=item_id).first()
    if item is None:
        raise ItemError("item not found", 404)
    return item


def create_item(code: str, name: str, *, unit: str = "piece", hs_code: str = "", tax_category: str = "",
                sale_type: str = "", actor_id: UUID) -> Item:
    if Item.objects.filter(code=code).exists():
        raise ItemError(f"item {code!r} already exists", 409)
    try:
        item = Item.objects.create(code=code, name=name, unit=unit, hs_code=hs_code,
                                   tax_category=tax_category, sale_type=sale_type)
    except IntegrityError:
        raise ItemError(f"item {code!r} already exists", 409)
    audit.record(actor_id, "item.created", entity="item", entity_id=str(item.id))
    return item


def update_item(item_id: UUID, changes: dict, *, actor_id: UUID) -> Item:
    item = get_item(item_id)
    if "code" in changes and changes["code"] != item.code:
        raise ItemError("item code cannot be changed", 422)
    fields = []
    for f in ("name", "unit", "hs_code", "tax_category", "sale_type", "is_active"):
        if f in changes:
            setattr(item, f, changes[f])
            fields.append(f)
    if fields:
        item.save(update_fields=fields)
    audit.record(actor_id, "item.updated", entity="item", entity_id=str(item.id))
    return item
