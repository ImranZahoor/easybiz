from uuid import UUID

from ninja import Router
from ninja.responses import Status

from easybiz.core.api.security import perm
from easybiz.modules.accounting import commands, queries
from easybiz.modules.accounting.models import Account, Company, JournalEntry, Period
from easybiz.modules.accounting.types import (
    AccountIn,
    AccountOut,
    AccountPatch,
    CompanyIn,
    CompanyOut,
    ExceptionOut,
    JournalIn,
    JournalOut,
    PeriodIn,
    PeriodOut,
    PeriodStatusIn,
)

router = Router(tags=["accounting"])

READ = perm("accounting.read")
ACCOUNT = perm("accounting.account.manage")
CREATE = perm("accounting.journal.create")
APPROVE = perm("accounting.journal.approve")
POST = perm("accounting.journal.post")
PERIOD = perm("accounting.period.close")


@router.get("/companies", auth=READ, response=list[CompanyOut])
def list_companies(request):
    return [CompanyOut.of(c) for c in Company.objects.order_by("code")]


@router.post("/companies", auth=ACCOUNT, response={201: CompanyOut})
def create_company(request, data: CompanyIn):
    c = commands.create_company(data.code, data.name, base_currency=data.base_currency, actor_id=request.auth.id)
    return Status(201, CompanyOut.of(c))


@router.get("/companies/{company_id}/accounts", auth=READ, response=list[AccountOut])
def list_accounts(request, company_id: UUID):
    return [AccountOut.of(a) for a in Account.objects.filter(company_id=company_id).order_by("code")]


@router.post("/companies/{company_id}/accounts", auth=ACCOUNT, response={201: AccountOut})
def create_account(request, company_id: UUID, data: AccountIn):
    a = commands.create_account(company_id, data.code, data.name, data.type, control_type=data.control_type,
                                parent_id=data.parent_id, currency=data.currency,
                                required_dimensions=data.required_dimensions, actor_id=request.auth.id)
    return Status(201, AccountOut.of(a))


@router.patch("/accounts/{account_id}", auth=ACCOUNT, response=AccountOut)
def update_account(request, account_id: UUID, data: AccountPatch):
    a = commands.update_account(account_id, data.dict(exclude_unset=True), actor_id=request.auth.id)
    return AccountOut.of(a)


@router.get("/companies/{company_id}/periods", auth=READ, response=list[PeriodOut])
def list_periods(request, company_id: UUID):
    return [PeriodOut.of(p) for p in Period.objects.filter(company_id=company_id).order_by("start")]


@router.post("/companies/{company_id}/periods", auth=PERIOD, response={201: PeriodOut})
def create_period(request, company_id: UUID, data: PeriodIn):
    p = commands.create_period(company_id, data.fiscal_year, data.start, data.end, actor_id=request.auth.id)
    return Status(201, PeriodOut.of(p))


@router.post("/periods/{period_id}/status", auth=PERIOD, response=PeriodOut)
def set_period_status(request, period_id: UUID, data: PeriodStatusIn):
    return PeriodOut.of(commands.set_period_status(period_id, data.status, actor_id=request.auth.id))


@router.get("/companies/{company_id}/journals", auth=READ, response=list[JournalOut])
def list_journals(request, company_id: UUID):
    qs = JournalEntry.objects.filter(company_id=company_id).prefetch_related("lines").order_by("-date", "-created_at")
    return [JournalOut.of(e) for e in qs]


@router.post("/companies/{company_id}/journals", auth=CREATE, response={201: JournalOut})
def create_journal(request, company_id: UUID, data: JournalIn):
    lines = [ln.dict() for ln in data.lines]
    e = commands.create_journal(company_id, data.date, lines, memo=data.memo, actor_id=request.auth.id)
    return Status(201, JournalOut.of(e))


@router.post("/journals/{entry_id}/submit", auth=CREATE, response=JournalOut)
def submit_journal(request, entry_id: UUID):
    return JournalOut.of(commands.submit_journal(entry_id, actor_id=request.auth.id))


@router.post("/journals/{entry_id}/approve", auth=APPROVE, response=JournalOut)
def approve_journal(request, entry_id: UUID):
    return JournalOut.of(commands.approve_journal(entry_id, actor_id=request.auth.id))


@router.post("/journals/{entry_id}/post", auth=POST, response=JournalOut)
def post_journal(request, entry_id: UUID):
    return JournalOut.of(commands.post_journal(entry_id, actor_id=request.auth.id))


@router.post("/journals/{entry_id}/reverse", auth=POST, response=JournalOut)
def reverse_journal(request, entry_id: UUID):
    return JournalOut.of(commands.reverse_journal(entry_id, actor_id=request.auth.id))


@router.get("/exceptions", auth=READ, response=list[ExceptionOut])
def list_exceptions(request):
    return [ExceptionOut.of(q) for q in queries.list_exceptions()]


@router.post("/exceptions/{exception_id}/replay", auth=POST)
def replay_exception(request, exception_id: UUID):
    number = commands.replay(exception_id, actor_id=request.auth.id)
    return {"posted": number is not None, "number": number}
