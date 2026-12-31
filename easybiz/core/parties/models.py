import uuid

from django.db import models


class Party(models.Model):
    """A shared business partner — customer and/or supplier. Core identity + contact only; finance
    fields (credit limit, terms, withholding category) live in the receivables/payables modules,
    keyed to this party by UUID. Referenced across modules by id; never FK'd from a module."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=200)
    is_customer = models.BooleanField(default=False)
    is_supplier = models.BooleanField(default=False)
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=40, blank=True, default="")
    address = models.CharField(max_length=400, blank=True, default="")
    tax_status = models.CharField(max_length=20, blank=True, default="")  # registered / unregistered / exempt
    tax_number = models.CharField(max_length=40, blank=True, default="")  # NTN/STRN
    currency = models.CharField(max_length=3, default="PKR")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "parties_party"
        indexes = [models.Index(fields=["is_customer"]), models.Index(fields=["is_supplier"])]


class PartyBankAccount(models.Model):
    """A party's bank account (shared — used by receivables for receipts and payables for payments)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    party = models.ForeignKey(Party, on_delete=models.CASCADE, related_name="bank_accounts")
    title = models.CharField(max_length=200)
    bank = models.CharField(max_length=120, blank=True, default="")
    number = models.CharField(max_length=60, blank=True, default="")
    iban = models.CharField(max_length=40, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "parties_bank_account"
