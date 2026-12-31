from __future__ import annotations

from uuid import UUID

from django.db import IntegrityError

from easybiz.core.audit import service as audit
from easybiz.core.errors import DomainError
from easybiz.core.parties.models import Party, PartyBankAccount


class PartyError(DomainError):
    """An invalid party operation (maps to its HTTP status)."""


def list_parties(role: str | None = None) -> list[Party]:
    qs = Party.objects.order_by("code")
    if role == "customer":
        qs = qs.filter(is_customer=True)
    elif role == "supplier":
        qs = qs.filter(is_supplier=True)
    return list(qs.prefetch_related("bank_accounts"))


def get_party(party_id: UUID) -> Party:
    party = Party.objects.filter(id=party_id).prefetch_related("bank_accounts").first()
    if party is None:
        raise PartyError("party not found", 404)
    return party


def create_party(code: str, name: str, *, is_customer: bool = False, is_supplier: bool = False,
                 email: str = "", phone: str = "", address: str = "", tax_status: str = "",
                 tax_number: str = "", currency: str = "PKR", actor_id: UUID) -> Party:
    if Party.objects.filter(code=code).exists():
        raise PartyError(f"party {code!r} already exists", 409)
    try:
        party = Party.objects.create(
            code=code, name=name, is_customer=is_customer, is_supplier=is_supplier, email=email,
            phone=phone, address=address, tax_status=tax_status, tax_number=tax_number, currency=currency)
    except IntegrityError:
        raise PartyError(f"party {code!r} already exists", 409)
    audit.record(actor_id, "party.created", entity="party", entity_id=str(party.id))
    return party


def update_party(party_id: UUID, changes: dict, *, actor_id: UUID) -> Party:
    """Edit a party; `code` is immutable (referenced by value across modules)."""
    party = get_party(party_id)
    if "code" in changes and changes["code"] != party.code:
        raise PartyError("party code cannot be changed", 422)
    fields = []
    for f in ("name", "is_customer", "is_supplier", "email", "phone", "address",
              "tax_status", "tax_number", "currency", "is_active"):
        if f in changes:
            setattr(party, f, changes[f])
            fields.append(f)
    if fields:
        party.save(update_fields=fields)
    audit.record(actor_id, "party.updated", entity="party", entity_id=str(party.id))
    return party


def add_bank_account(party_id: UUID, title: str, bank: str = "", number: str = "", iban: str = "",
                     *, actor_id: UUID) -> PartyBankAccount:
    party = get_party(party_id)
    row = PartyBankAccount.objects.create(party=party, title=title, bank=bank, number=number, iban=iban)
    audit.record(actor_id, "party.bank_added", entity="party", entity_id=str(party.id))
    return row
