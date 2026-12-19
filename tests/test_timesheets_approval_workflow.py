from datetime import date

from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.core.workflow import service as workflow
from easybiz.core.workflow.models import ApprovalRequest
from easybiz.modules.hr.models import Employee
from easybiz.modules.timesheets.enums import EntryStatus
from easybiz.modules.timesheets.models import Entry, Project
from easybiz.modules.timesheets import commands
from easybiz.modules.timesheets.types import SubmitEntryParams
from tests.test_timesheets_entries_api import _add_user, _setup


def _entry(tenant, user_id, project):
    return Entry.objects.create(
        user_id=user_id, project=project, work_date=date(2026, 11, 3), hours="8.00",
        status=EntryStatus.DRAFT,
    )


def _pending_task(entry_id):
    req = ApprovalRequest.objects.get(entity_type="timesheets.entry", entity_id=entry_id)
    return req, req.tasks.get(status="pending")


def test_submit_opens_workflow_to_manager(synced, provision):
    tenant = provision(slug="tw1", modules=("hr", "timesheets"))
    with tenant_context(tenant):
        mgr_user, _ = _add_user(tenant, "m@tw1.test", [])
        author, _ = _add_user(tenant, "a@tw1.test", [])
        mgr = Employee.objects.create(employee_no="M", first_name="M", last_name="G", hire_date=date(2026, 1, 1), user_id=mgr_user.id)
        Employee.objects.create(employee_no="A", first_name="A", last_name="P", hire_date=date(2026, 1, 1), user_id=author.id, manager_id=mgr.id)
        p = Project.objects.create(code="P1", name="P1")
        e = _entry(tenant, author.id, p)
        commands.submit_entry(SubmitEntryParams(user_id=author.id, entry_id=e.id))
        req, task = _pending_task(e.id)
        assert task.assignee_id == mgr_user.id
        assert req.context["hours"] == 8.0 and req.context["project_code"] == "P1"
        # Timesheets rows display the submitter's user label (like EntryOut.user.label); this test
        # user has no profile name, so the label falls back to the email.
        assert req.context["employee_name"] == "a@tw1.test"


def test_approve_sets_entry_approved_with_event_parity(synced, provision):
    tenant, _ = _setup(provision, "tw2")
    with tenant_context(tenant):
        appr, _ = _add_user(tenant, "app@tw2.test", ["timesheet_approver"])
        author, _ = _add_user(tenant, "a@tw2.test", [])  # no manager → role fallback
        p = Project.objects.create(code="PX", name="PX")
        e = _entry(tenant, author.id, p)
        commands.submit_entry(SubmitEntryParams(user_id=author.id, entry_id=e.id))
        req, task = _pending_task(e.id)
        assert task.assignee_id == appr.id  # fell back to timesheet_approver role
        workflow.act(task.id, appr.id, "approve")
        e.refresh_from_db()
        assert e.status == EntryStatus.APPROVED and e.reviewed_by == appr.id
        ev = OutboxEvent.objects.filter(name="timesheets.entry.approved", payload__entry_id=str(e.id)).first()
        assert ev is not None
        assert set(ev.payload) == {"entry_id", "user_id", "project_id", "work_date", "hours"}
        assert ev.payload["hours"] == "8.00"


def test_reject_sets_entry_rejected(synced, provision):
    tenant, _ = _setup(provision, "tw3")
    with tenant_context(tenant):
        appr, _ = _add_user(tenant, "app@tw3.test", ["timesheet_approver"])
        author, _ = _add_user(tenant, "a@tw3.test", [])
        p = Project.objects.create(code="PR", name="PR")
        e = _entry(tenant, author.id, p)
        commands.submit_entry(SubmitEntryParams(user_id=author.id, entry_id=e.id))
        req, task = _pending_task(e.id)
        workflow.act(task.id, appr.id, "reject", comment="redo")
        e.refresh_from_db()
        assert e.status == EntryStatus.REJECTED
        assert OutboxEvent.objects.filter(name="timesheets.entry.rejected").exists()


def test_reject_reason_enforced_when_required(synced, provision):
    import uuid

    from easybiz.core.settings import service as settings_service
    from easybiz.modules.timesheets.commands import TimesheetError

    tenant, _ = _setup(provision, "tw5")
    with tenant_context(tenant):
        settings_service.put_settings("timesheets", {"require_reject_reason": True}, uuid.uuid4())
        appr, _ = _add_user(tenant, "app@tw5.test", ["timesheet_approver"])
        author, _ = _add_user(tenant, "a@tw5.test", [])
        p = Project.objects.create(code="RR", name="RR")
        e = _entry(tenant, author.id, p)
        commands.submit_entry(SubmitEntryParams(user_id=author.id, entry_id=e.id))
        req, task = _pending_task(e.id)
        import pytest

        with pytest.raises(TimesheetError):
            workflow.act(task.id, appr.id, "reject")  # blank reason blocked
        workflow.act(task.id, appr.id, "reject", comment="please fix")  # with reason OK
        e.refresh_from_db()
        assert e.status == EntryStatus.REJECTED and e.reviewed_at is not None


def test_submitter_cannot_approve_own(synced, provision):
    tenant, _ = _setup(provision, "tw4")
    with tenant_context(tenant):
        author, _t = _add_user(tenant, "a@tw4.test", ["timesheet_approver"])  # author holds approver role
        other, _ = _add_user(tenant, "o@tw4.test", ["timesheet_approver"])
        p = Project.objects.create(code="PS", name="PS")
        e = _entry(tenant, author.id, p)
        commands.submit_entry(SubmitEntryParams(user_id=author.id, entry_id=e.id))
        req, task = _pending_task(e.id)
        assert task.assignee_id == other.id  # author excluded by SoD


def test_backfill_opens_requests_for_in_flight_submitted_entries(synced, provision):
    tenant = provision(slug="tw6", modules=("hr", "timesheets"))
    with tenant_context(tenant):
        from easybiz.modules.timesheets import seed

        mgr_user, _ = _add_user(tenant, "m@tw6.test", [])
        author, _ = _add_user(tenant, "a@tw6.test", [])
        mgr = Employee.objects.create(employee_no="M", first_name="M", last_name="G", hire_date=date(2026, 1, 1), user_id=mgr_user.id)
        Employee.objects.create(employee_no="A", first_name="A", last_name="P", hire_date=date(2026, 1, 1), user_id=author.id, manager_id=mgr.id)
        p = Project.objects.create(code="P6", name="P6")
        # Simulate a pre-migration submitted entry with no workflow request.
        e = Entry.objects.create(user_id=author.id, project=p, work_date=date(2026, 11, 3), hours="8.00", status=EntryStatus.SUBMITTED)
        assert not ApprovalRequest.objects.filter(entity_id=e.id).exists()
        seed.backfill_in_flight()
        req, task = _pending_task(e.id)
        assert task.assignee_id == mgr_user.id and req.context["project_code"] == "P6"
        # Idempotent.
        seed.backfill_in_flight()
        assert ApprovalRequest.objects.filter(entity_id=e.id).count() == 1
