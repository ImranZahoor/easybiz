from datetime import date
from decimal import Decimal

from django_tenants.utils import tenant_context

from easybiz.core.events.models import OutboxEvent
from easybiz.core.users import service as users
from easybiz.core.workflow import service as workflow
from easybiz.modules.payroll import commands
from easybiz.modules.payroll.enums import PayRunStatus
from easybiz.modules.payroll.models import PayComponent, StructureComponent
from tests.test_payroll_run_lifecycle import FROM, _approver, _group, _member, _pending, _run, _structure


def _paid_run_with_contributions(tenant):
    group, s = _group(), _structure()
    PayComponent.objects.create(
        code="union_due", name="Union due", kind="deduction", method="fixed",
        config={"amount": "5000"}, effective_from=FROM,
    )
    PayComponent.objects.create(
        code="grp_ins", name="Group insurance (employer)", kind="employer_contribution", method="fixed",
        config={"amount": "6000"}, effective_from=FROM,
    )
    StructureComponent.objects.create(structure=s, component_code="union_due", order=1)
    StructureComponent.objects.create(structure=s, component_code="grp_ins", order=2)
    _member(group, s, "E")
    submitter = users.create_user("sub@pe.test", tenant, password="change-me-now")
    approver = _approver(tenant, "app@pe.test")
    run = _run(group, submitter.id)
    commands.compute_run(run, submitter.id)
    commands.submit_run(run, submitter.id)
    _req, task = _pending(run)
    workflow.act(task.id, approver.id, "approve")
    run.refresh_from_db()
    return run, submitter


def test_completed_payload_is_dept_totals_and_balances(synced, provision):
    tenant = provision(slug="pe1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        run, submitter = _paid_run_with_contributions(tenant)
        commands.mark_paid(run, submitter.id)
        p = OutboxEvent.objects.get(name="payroll.run.completed", payload__run_id=str(run.id)).payload
        assert p["version"] == 2 and p["currency"] == "PKR"
        assert p["period"] == {"start": "2026-11-01", "end": "2026-11-30"}
        assert {d["code"]: d["amount"] for d in p["deductions"]}["union_due"] == "5000.0000"
        assert {d["code"]: d["amount"] for d in p["employer_liabilities"]}["grp_ins"] == "6000.0000"
        debits = sum(Decimal(d["gross"]) + Decimal(d["employer_contributions"]) for d in p["departments"])
        credits = (sum(Decimal(d["amount"]) for d in p["deductions"])
                   + sum(Decimal(d["amount"]) for d in p["employer_liabilities"])
                   + Decimal(p["net_pay"]))
        assert debits == credits


def test_reverse_run_emits_reversed_once(synced, provision):
    tenant = provision(slug="pe2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        run, submitter = _paid_run_with_contributions(tenant)
        commands.mark_paid(run, submitter.id)
        commands.reverse_run(run, submitter.id)
        run.refresh_from_db()
        assert run.status == PayRunStatus.REVERSED
        commands.reverse_run(run, submitter.id)  # idempotent
        evs = OutboxEvent.objects.filter(name="payroll.run.reversed", payload__run_id=str(run.id))
        assert evs.count() == 1 and evs.first().payload["version"] == 2
