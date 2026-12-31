import uuid

from django.db import models

from easybiz.modules.accounting.enums import (
    AccountType,
    ControlType,
    EntryStatus,
    ExceptionStatus,
    OpenItemStatus,
    PeriodStatus,
)

MONEY = dict(max_digits=19, decimal_places=4, default=0)


class Company(models.Model):
    """A posting entity inside the tenant; consolidation rolls several up."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=200)
    base_currency = models.CharField(max_length=3, default="PKR")
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "acc_company"


class Account(models.Model):
    """A chart-of-accounts line. Control accounts are posted to only by their subledger."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="accounts")
    code = models.CharField(max_length=30)
    name = models.CharField(max_length=200)
    parent = models.ForeignKey("self", on_delete=models.PROTECT, null=True, blank=True, related_name="children")
    type = models.CharField(max_length=12, choices=AccountType.choices())
    control_type = models.CharField(max_length=12, choices=ControlType.choices(), default=ControlType.NONE.value)
    currency = models.CharField(max_length=3, blank=True, default="")  # blank => company base currency
    required_dimensions = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "acc_account"
        constraints = [models.UniqueConstraint(fields=["company", "code"], name="uniq_account_company_code")]


class Period(models.Model):
    """A fiscal period; posting is allowed only while OPEN (SOFT_CLOSED = adjustments only)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="periods")
    fiscal_year = models.IntegerField()
    start = models.DateField()
    end = models.DateField()
    status = models.CharField(max_length=12, choices=PeriodStatus.choices(), default=PeriodStatus.OPEN.value)

    class Meta:
        db_table = "acc_period"
        constraints = [models.UniqueConstraint(fields=["company", "start"], name="uniq_period_company_start")]


class JournalEntry(models.Model):
    """A balanced double-entry voucher. Once POSTED it and its lines are immutable (DB-enforced)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="entries")
    number = models.CharField(max_length=40, blank=True, default="")
    date = models.DateField()
    period = models.ForeignKey(Period, on_delete=models.PROTECT, related_name="entries")
    status = models.CharField(max_length=20, choices=EntryStatus.choices(), default=EntryStatus.DRAFT.value)
    memo = models.CharField(max_length=500, blank=True, default="")
    source_ref = models.CharField(max_length=200, blank=True, default="")  # e.g. payroll:run:<id>
    idempotency_key = models.CharField(max_length=200, null=True, blank=True, unique=True)
    reversal_of = models.ForeignKey("self", on_delete=models.PROTECT, null=True, blank=True, related_name="reversals")
    created_by = models.UUIDField(null=True, blank=True)
    approved_by = models.UUIDField(null=True, blank=True)
    posted_by = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    posted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "acc_journal_entry"
        indexes = [models.Index(fields=["company", "status", "date"])]


class JournalLine(models.Model):
    """One debit-or-credit posting line, in document and base currency, tagged with dimensions."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    entry = models.ForeignKey(JournalEntry, on_delete=models.CASCADE, related_name="lines")
    account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name="lines")
    party_id = models.UUIDField(null=True, blank=True)
    debit = models.DecimalField(**MONEY)
    credit = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3, default="PKR")
    rate = models.DecimalField(max_digits=19, decimal_places=8, default=1)
    base_debit = models.DecimalField(**MONEY)
    base_credit = models.DecimalField(**MONEY)
    dimensions = models.JSONField(default=dict, blank=True)
    branch_id = models.UUIDField(null=True, blank=True)
    dept_id = models.UUIDField(null=True, blank=True)
    cost_center_id = models.UUIDField(null=True, blank=True)
    project_id = models.UUIDField(null=True, blank=True)
    memo = models.CharField(max_length=500, blank=True, default="")
    sequence = models.PositiveSmallIntegerField(default=0)

    class Meta:
        db_table = "acc_journal_line"
        ordering = ["sequence"]


class Balance(models.Model):
    """Running debit/credit of an account in a period, per dimension key (materialised on posting)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(Account, on_delete=models.PROTECT, related_name="balances")
    period = models.ForeignKey(Period, on_delete=models.PROTECT, related_name="balances")
    dimension_key = models.CharField(max_length=200, blank=True, default="")
    debit = models.DecimalField(**MONEY)
    credit = models.DecimalField(**MONEY)

    class Meta:
        db_table = "acc_balance"
        constraints = [
            models.UniqueConstraint(fields=["account", "period", "dimension_key"], name="uniq_balance_acct_period_dim")
        ]


class PostingRule(models.Model):
    """Data-driven mapping from an event to journal lines; resolved by event + company + date."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, null=True, blank=True, related_name="posting_rules")
    event = models.CharField(max_length=100)
    conditions = models.JSONField(default=dict, blank=True)
    line_templates = models.JSONField(default=list)
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "acc_posting_rule"
        indexes = [models.Index(fields=["event", "is_active"])]


class ArOpenItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="ar_open_items")
    party_id = models.UUIDField()
    document_ref = models.CharField(max_length=200)
    due_date = models.DateField(null=True, blank=True)
    amount = models.DecimalField(**MONEY)
    balance = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3, default="PKR")
    status = models.CharField(max_length=8, choices=OpenItemStatus.choices(), default=OpenItemStatus.OPEN.value)

    class Meta:
        db_table = "ar_open_item"


class ApOpenItem(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.PROTECT, related_name="ap_open_items")
    party_id = models.UUIDField()
    document_ref = models.CharField(max_length=200)
    due_date = models.DateField(null=True, blank=True)
    amount = models.DecimalField(**MONEY)
    balance = models.DecimalField(**MONEY)
    currency = models.CharField(max_length=3, default="PKR")
    status = models.CharField(max_length=8, choices=OpenItemStatus.choices(), default=OpenItemStatus.OPEN.value)

    class Meta:
        db_table = "ap_open_item"


class ArAllocation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    open_item = models.ForeignKey(ArOpenItem, on_delete=models.CASCADE, related_name="allocations")
    payment_ref = models.CharField(max_length=200)
    amount = models.DecimalField(**MONEY)
    date = models.DateField()

    class Meta:
        db_table = "ar_allocation"


class ApAllocation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    open_item = models.ForeignKey(ApOpenItem, on_delete=models.CASCADE, related_name="allocations")
    payment_ref = models.CharField(max_length=200)
    amount = models.DecimalField(**MONEY)
    date = models.DateField()

    class Meta:
        db_table = "ap_allocation"


class ExceptionQueue(models.Model):
    """A posting attempt that failed a business check — parked whole, replayed after the fix."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event = models.CharField(max_length=100)
    payload = models.JSONField(default=dict)
    reason = models.CharField(max_length=500)
    status = models.CharField(max_length=10, choices=ExceptionStatus.choices(), default=ExceptionStatus.OPEN.value)
    idempotency_key = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "acc_exception_queue"
        indexes = [models.Index(fields=["status", "created_at"])]
