from easybiz.core.kernel.registry import subscribe
from easybiz.modules.accounting import commands, posting
from easybiz.modules.accounting.enums import EntryStatus
from easybiz.modules.accounting.models import JournalEntry


def _run_key(run_id: str) -> str:
    return f"payroll:run:{run_id}"


@subscribe("payroll.run.completed")
def post_salary_journal(event):
    """Post the salary journal for a completed pay run via its seeded PostingRule. Idempotent: the
    run-scoped key makes redelivery (or a manual replay) a no-op."""
    payload = dict(event["payload"])
    run_id = payload["run_id"]
    payload["idempotency_key"] = _run_key(run_id)
    payload["source_ref"] = _run_key(run_id)
    posting.post("payroll.run.completed", payload, actor_id=None)


@subscribe("payroll.run.reversed")
def reverse_salary_journal(event):
    """Reverse the posted salary journal when a pay run is voided."""
    entry = JournalEntry.objects.filter(
        idempotency_key=_run_key(event["payload"]["run_id"]), status=EntryStatus.POSTED.value
    ).first()
    if entry is not None:
        commands.reverse_journal(entry.id, actor_id=None)
