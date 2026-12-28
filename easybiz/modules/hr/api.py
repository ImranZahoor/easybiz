from datetime import date
from uuid import UUID

from django.http import StreamingHttpResponse
from ninja import File, Router
from ninja.errors import HttpError
from ninja.files import UploadedFile
from ninja.responses import Status

from easybiz.core.api.refs import label_users
from easybiz.core.api.security import authenticated, perm
from easybiz.core.iam import cache as iam_cache
from easybiz.core.iam import service as iam
from easybiz.core.kernel import capabilities
from easybiz.core.settings import service as settings
from easybiz.modules.hr import commands, queries
from easybiz.modules.hr.types import (
    AccrualRunIn,
    AccrualRunOut,
    AccrualRunRowOut,
    CalendarIn,
    CalendarOut,
    CalendarPatch,
    CaseIn,
    CaseOut,
    CasePatch,
    ChecklistItemOut,
    ChecklistRunOut,
    ChecklistTemplateIn,
    ChecklistTemplateItemIn,
    ChecklistTemplateItemOut,
    ChecklistTemplateOut,
    ChecklistTemplatePatch,
    ContractIn,
    ContractOut,
    ContractPatch,
    CreateEmployeeParams,
    CustomFieldIn,
    CustomFieldOut,
    DocumentIn,
    DocumentOut,
    DocumentPatch,
    EducationIn,
    EducationOut,
    EducationPatch,
    EmployeeIn,
    EmployeeOut,
    BankAccountIn,
    BankAccountOut,
    BankAccountPatch,
    EmployeePatch,
    EmploymentEventOut,
    PayAccountOut,
    PayDetailsOut,
    ExperienceIn,
    ExperienceOut,
    ExperiencePatch,
    HeadcountRowOut,
    HolidayIn,
    HolidayOut,
    HrPolicyIn,
    HrPolicyOut,
    HrPolicyPatch,
    LeaveBalanceOut,
    LeaveDecisionIn,
    LeaveRequestIn,
    LeaveRequestOut,
    LeaveTypeIn,
    LeaveTypeOut,
    LeaveTypePatch,
    LeaveUtilizationRowOut,
    MePatch,
    PolicyAckOut,
    CadreIn,
    CadreOut,
    CadrePatch,
    DocumentKindIn,
    DocumentKindOut,
    DocumentKindPatch,
    GradeIn,
    GradeOut,
    GradePatch,
    PositionIn,
    PositionOut,
    PositionPatch,
    ProbationRowOut,
    TeamMemberOut,
    TenureOut,
    TerminateIn,
    TurnoverOut,
)

router = Router()


def _labels_for(employees) -> dict[str, str]:
    """Labels across a batch: `user_id` from core users, `manager_id` from employee rows."""
    labels = label_users({e.user_id for e in employees if e.user_id})
    labels.update(queries.employee_labels({e.manager_id for e in employees if e.manager_id}))
    return labels


@router.get("/positions", auth=perm("hr.employee.read"), response=list[PositionOut])
def list_positions(request):
    """Every position, ordered by title."""
    return [PositionOut.of(p) for p in queries.list_positions()]


@router.post("/positions", auth=perm("hr.position.manage"), response={201: PositionOut})
def create_position(request, data: PositionIn):
    """Create a position; `code`, if given, must be unique (409)."""
    position = commands.create_position(actor_id=request.auth.id, **data.model_dump())
    return Status(201, PositionOut.of(position))


@router.patch("/positions/{position_id}", auth=perm("hr.position.manage"), response=PositionOut)
def update_position(request, position_id: UUID, data: PositionPatch):
    """Edit a position; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    position = commands.update_position(position_id, changes, request.auth.id)
    return PositionOut.of(position)


@router.get("/grades", auth=perm("hr.config.read"), response=list[GradeOut])
def list_grades(request):
    """Every grade, ordered by level then code."""
    return [GradeOut.of(g) for g in queries.list_grades()]


@router.post("/grades", auth=perm("hr.settings.manage"), response={201: GradeOut})
def create_grade(request, data: GradeIn):
    """Create a grade; `code` must be unique (409)."""
    grade = commands.create_grade(actor_id=request.auth.id, **data.model_dump())
    return Status(201, GradeOut.of(grade))


@router.patch("/grades/{grade_id}", auth=perm("hr.settings.manage"), response=GradeOut)
def update_grade(request, grade_id: UUID, data: GradePatch):
    """Edit a grade; `code` is immutable (422 if changed). Omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return GradeOut.of(commands.update_grade(grade_id, changes, actor_id=request.auth.id))


@router.get("/cadres", auth=perm("hr.config.read"), response=list[CadreOut])
def list_cadres(request):
    """Every cadre / job family, ordered by code."""
    return [CadreOut.of(c) for c in queries.list_cadres()]


@router.post("/cadres", auth=perm("hr.settings.manage"), response={201: CadreOut})
def create_cadre(request, data: CadreIn):
    """Create a cadre; `code` must be unique (409)."""
    cadre = commands.create_cadre(actor_id=request.auth.id, **data.model_dump())
    return Status(201, CadreOut.of(cadre))


@router.patch("/cadres/{cadre_id}", auth=perm("hr.settings.manage"), response=CadreOut)
def update_cadre(request, cadre_id: UUID, data: CadrePatch):
    """Edit a cadre; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return CadreOut.of(commands.update_cadre(cadre_id, changes, actor_id=request.auth.id))


@router.get("/document-kinds", auth=perm("hr.config.read"), response=list[DocumentKindOut])
def list_document_kinds(request):
    """Every document kind, ordered by name."""
    return [DocumentKindOut.of(k) for k in queries.list_document_kinds()]


@router.post("/document-kinds", auth=perm("hr.settings.manage"), response={201: DocumentKindOut})
def create_document_kind(request, data: DocumentKindIn):
    """Create a document kind; `name` must be unique (409)."""
    kind = commands.create_document_kind(actor_id=request.auth.id, **data.model_dump())
    return Status(201, DocumentKindOut.of(kind))


@router.patch("/document-kinds/{kind_id}", auth=perm("hr.settings.manage"), response=DocumentKindOut)
def update_document_kind(request, kind_id: UUID, data: DocumentKindPatch):
    """Edit a document kind; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return DocumentKindOut.of(commands.update_document_kind(kind_id, changes, actor_id=request.auth.id))


@router.get("/employees", auth=perm("hr.employee.read"), response=list[EmployeeOut])
def list_employees(request):
    """Every employee, ordered by employee_no."""
    employees = queries.list_employees()
    labels = _labels_for(employees)
    return [EmployeeOut.of(e, labels) for e in employees]


@router.post("/employees", auth=perm("hr.employee.manage"), response={201: EmployeeOut})
def create_employee(request, data: EmployeeIn):
    """Create an employee; `employee_no` and a live `user_id` link must each be unique (409)."""
    params = CreateEmployeeParams(actor_id=request.auth.id, **data.model_dump())
    return Status(201, commands.create_employee(params))


@router.get("/employees/{employee_id}", auth=perm("hr.employee.read"), response=EmployeeOut)
def get_employee(request, employee_id: UUID):
    """A single employee by id."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HttpError(404, "employee not found")
    return EmployeeOut.of(employee, _labels_for([employee]))


@router.patch("/employees/{employee_id}", auth=perm("hr.employee.manage"), response=EmployeeOut)
def update_employee(request, employee_id: UUID, data: EmployeePatch):
    """Edit an employee; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_employee(employee_id, changes, request.auth.id)


@router.post(
    "/employees/{employee_id}/terminate", auth=perm("hr.employee.manage"), response=EmployeeOut
)
def terminate_employee(request, employee_id: UUID, data: TerminateIn):
    """Terminate an employee; terminating an already-terminated employee is a 409."""
    return commands.terminate_employee(
        employee_id, data.effective_date, request.auth.id, note=data.note
    )


@router.get(
    "/employees/{employee_id}/bank-accounts",
    auth=perm("hr.bankaccount.manage"),
    response=list[BankAccountOut],
)
def list_bank_accounts(request, employee_id: UUID):
    return [BankAccountOut.of(a) for a in queries.list_bank_accounts(employee_id)]


@router.post(
    "/employees/{employee_id}/bank-accounts",
    auth=perm("hr.bankaccount.manage"),
    response={201: BankAccountOut},
)
def add_bank_account(request, employee_id: UUID, data: BankAccountIn):
    account = commands.add_bank_account(employee_id, data.model_dump(), actor_id=request.auth.id)
    return 201, BankAccountOut.of(account)


@router.patch(
    "/bank-accounts/{account_id}", auth=perm("hr.bankaccount.manage"), response=BankAccountOut
)
def update_bank_account(request, account_id: UUID, data: BankAccountPatch):
    account = commands.update_bank_account(
        account_id, data.model_dump(exclude_unset=True), actor_id=request.auth.id
    )
    return BankAccountOut.of(account)


@router.delete(
    "/bank-accounts/{account_id}", auth=perm("hr.bankaccount.manage"), response={204: None}
)
def remove_bank_account(request, account_id: UUID):
    commands.remove_bank_account(account_id, actor_id=request.auth.id)
    return 204, None


@router.post(
    "/bank-accounts/{account_id}/approve",
    auth=perm("hr.bankaccount.approve"),
    response=BankAccountOut,
)
def approve_bank_account(request, account_id: UUID):
    return BankAccountOut.of(commands.approve_bank_account(account_id, actor_id=request.auth.id))


@router.get(
    "/employees/{employee_id}/pay-details", auth=perm("hr.paydetails.read"), response=PayDetailsOut
)
def employee_pay_details(request, employee_id: UUID):
    from easybiz.core.contracts import EmployeePayDetails

    pd = capabilities.get(EmployeePayDetails).get(employee_id)
    if pd is None:
        raise commands.HrError("employee not found", 404)
    return PayDetailsOut(
        employee_id=str(pd.employee_id),
        national_id=pd.national_id,
        accounts=[
            PayAccountOut(
                id=str(a.id),
                bank_name=a.bank_name,
                account_title=a.account_title,
                account_number=a.account_number,
                iban=a.iban,
                is_primary=a.is_primary,
            )
            for a in pd.accounts
        ],
    )


@router.get(
    "/employees/{employee_id}/history",
    auth=perm("hr.employee.read"),
    response=list[EmploymentEventOut],
)
def employee_history(request, employee_id: UUID):
    """An employee's employment-event history, newest first."""
    return [EmploymentEventOut.of(e) for e in queries.employee_history(employee_id)]


@router.get(
    "/employees/{employee_id}/checklists",
    auth=perm("hr.employee.read"),
    response=list[ChecklistRunOut],
)
def list_checklist_runs(request, employee_id: UUID):
    """An employee's checklist runs, with their items, oldest first."""
    return [ChecklistRunOut.of(r) for r in queries.list_checklist_runs(employee_id)]


@router.get("/custom-fields", auth=perm("hr.config.read"), response=list[CustomFieldOut])
def list_custom_fields(request):
    """Every registered custom field, ordered by order then label."""
    return [CustomFieldOut.of(f) for f in queries.list_custom_fields()]


@router.post("/custom-fields", auth=perm("hr.customfield.manage"), response={201: CustomFieldOut})
def create_custom_field(request, data: CustomFieldIn):
    """Register a custom field; `key` must be unique (409)."""
    field = commands.create_custom_field(actor_id=request.auth.id, **data.model_dump())
    return Status(201, CustomFieldOut.of(field))


@router.get("/me", auth=authenticated, response=EmployeeOut)
def me(request):
    """The caller's own employee record; 404 if the caller is not an employee."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    return EmployeeOut.of(employee, _labels_for([employee]))


@router.patch("/me", auth=authenticated, response=EmployeeOut)
def update_me(request, data: MePatch):
    """Self-service edit; only safe contact fields and employee-editable custom keys apply."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    changes = data.model_dump(exclude_unset=True, exclude={"custom"})
    return commands.update_own_profile(employee.id, changes, data.custom, request.auth.id)


@router.post("/me/photo", auth=authenticated, response=EmployeeOut)
def upload_my_photo(request, file: UploadedFile = File(...)):
    """ESS: set the caller's own profile photo (image only)."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    return commands.set_employee_photo(employee.id, file, request.auth.id)


@router.get("/me/photo", auth=authenticated)
def download_my_photo(request):
    """ESS: stream the caller's own photo inline for an <img> (nosniff)."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    stored, chunks = commands.open_employee_photo(employee.id)
    response = StreamingHttpResponse(chunks, content_type=stored.mime or "application/octet-stream")
    response["Content-Disposition"] = "inline"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@router.get("/me/reports", auth=authenticated, response=list[TeamMemberOut])
def my_reports(request):
    """The caller's transitive reports via the manager chain; 404 if not an employee."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    ids = queries.report_ids_for_manager(employee.id)
    reports = queries.employees_by_ids(ids)
    labels = _labels_for(reports)
    return [TeamMemberOut.of(e, labels) for e in reports]


@router.get("/me/reports/leave", auth=authenticated, response=list[LeaveRequestOut])
def my_reports_leave(request, status: str | None = None):
    """Leave requests belonging to the caller's reports; 404 if not an employee."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    ids = queries.report_ids_for_manager(employee.id)
    requests = queries.leave_requests_for_employees(ids, status=status)
    return [LeaveRequestOut.of(r) for r in requests]


@router.get(
    "/employees/{employee_id}/education",
    auth=perm("hr.employee.read"),
    response=list[EducationOut],
)
def list_education(request, employee_id: UUID):
    """An employee's education records, oldest first."""
    return [EducationOut.of(e) for e in queries.list_education(employee_id)]


@router.post(
    "/employees/{employee_id}/education",
    auth=perm("hr.employee.manage"),
    response={201: EducationOut},
)
def add_education(request, employee_id: UUID, data: EducationIn):
    """Add an education record to an employee's profile; 404 if the employee doesn't exist."""
    return Status(201, commands.add_education(employee_id, data))


@router.patch(
    "/employees/{employee_id}/education/{edu_id}",
    auth=perm("hr.employee.manage"),
    response=EducationOut,
)
def update_education(request, employee_id: UUID, edu_id: UUID, data: EducationPatch):
    """Edit an education record; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_education(employee_id, edu_id, changes)


@router.delete(
    "/employees/{employee_id}/education/{edu_id}",
    auth=perm("hr.employee.manage"),
    response={204: None},
)
def remove_education(request, employee_id: UUID, edu_id: UUID):
    """Remove an education record."""
    commands.remove_education(employee_id, edu_id)
    return Status(204, None)


@router.get(
    "/employees/{employee_id}/experience",
    auth=perm("hr.employee.read"),
    response=list[ExperienceOut],
)
def list_experience(request, employee_id: UUID):
    """An employee's work-experience records, oldest first."""
    return [ExperienceOut.of(e) for e in queries.list_experience(employee_id)]


@router.post(
    "/employees/{employee_id}/experience",
    auth=perm("hr.employee.manage"),
    response={201: ExperienceOut},
)
def add_experience(request, employee_id: UUID, data: ExperienceIn):
    """Add a work-experience record to an employee's profile; 404 if the employee doesn't exist."""
    return Status(201, commands.add_experience(employee_id, data))


@router.patch(
    "/employees/{employee_id}/experience/{exp_id}",
    auth=perm("hr.employee.manage"),
    response=ExperienceOut,
)
def update_experience(request, employee_id: UUID, exp_id: UUID, data: ExperiencePatch):
    """Edit a work-experience record; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_experience(employee_id, exp_id, changes)


@router.delete(
    "/employees/{employee_id}/experience/{exp_id}",
    auth=perm("hr.employee.manage"),
    response={204: None},
)
def remove_experience(request, employee_id: UUID, exp_id: UUID):
    """Remove a work-experience record."""
    commands.remove_experience(employee_id, exp_id)
    return Status(204, None)


@router.get(
    "/employees/{employee_id}/contracts",
    auth=perm("hr.contract.read"),
    response=list[ContractOut],
)
def list_contracts(request, employee_id: UUID):
    """An employee's employment contracts, oldest first."""
    return [ContractOut.of(c) for c in queries.list_contracts(employee_id)]


@router.post(
    "/employees/{employee_id}/contracts",
    auth=perm("hr.contract.manage"),
    response={201: ContractOut},
)
def add_contract(request, employee_id: UUID, data: ContractIn):
    """Add an employment contract to an employee; 404 if the employee doesn't exist."""
    return Status(201, commands.add_contract(employee_id, data, request.auth.id))


@router.patch(
    "/employees/{employee_id}/contracts/{contract_id}",
    auth=perm("hr.contract.manage"),
    response=ContractOut,
)
def update_contract(request, employee_id: UUID, contract_id: UUID, data: ContractPatch):
    """Edit a contract; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_contract(employee_id, contract_id, changes, request.auth.id)


@router.delete(
    "/employees/{employee_id}/contracts/{contract_id}",
    auth=perm("hr.contract.manage"),
    response={204: None},
)
def remove_contract(request, employee_id: UUID, contract_id: UUID):
    """Remove a contract."""
    commands.remove_contract(employee_id, contract_id, request.auth.id)
    return Status(204, None)


@router.get(
    "/employees/{employee_id}/documents",
    auth=perm("hr.document.read"),
    response=list[DocumentOut],
)
def list_documents(request, employee_id: UUID):
    """An employee's documents, oldest first."""
    return [DocumentOut.of(d) for d in queries.list_documents(employee_id)]


@router.post(
    "/employees/{employee_id}/documents",
    auth=perm("hr.document.manage"),
    response={201: DocumentOut},
)
def add_document(request, employee_id: UUID, data: DocumentIn):
    """Add a document to an employee; 404 if the employee doesn't exist."""
    return Status(201, commands.add_document(employee_id, data, request.auth.id))


@router.patch(
    "/employees/{employee_id}/documents/{document_id}",
    auth=perm("hr.document.manage"),
    response=DocumentOut,
)
def update_document(request, employee_id: UUID, document_id: UUID, data: DocumentPatch):
    """Edit a document; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_document(employee_id, document_id, changes, request.auth.id)


@router.post(
    "/employees/{employee_id}/documents/{document_id}/upload",
    auth=perm("hr.document.manage"),
    response=DocumentOut,
)
def upload_document_file(request, employee_id: UUID, document_id: UUID, file: UploadedFile = File(...)):
    """Attach an uploaded file to a document (stores via core.files, sets its file_ref)."""
    return commands.attach_document_file(employee_id, document_id, file, request.auth.id)


@router.post("/employees/{employee_id}/photo", auth=perm("hr.employee.manage"), response=EmployeeOut)
def upload_employee_photo(request, employee_id: UUID, file: UploadedFile = File(...)):
    """Set the employee's profile photo (image only), stored via core.files."""
    return commands.set_employee_photo(employee_id, file, request.auth.id)


@router.get("/employees/{employee_id}/photo", auth=perm("hr.employee.read"))
def download_employee_photo(request, employee_id: UUID):
    """Stream the employee's photo inline for an <img> (image-validated on upload + nosniff)."""
    stored, chunks = commands.open_employee_photo(employee_id)
    response = StreamingHttpResponse(chunks, content_type=stored.mime or "application/octet-stream")
    response["Content-Disposition"] = "inline"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@router.get("/employees/{employee_id}/documents/{document_id}/download", auth=perm("hr.document.read"))
def download_document_file(request, employee_id: UUID, document_id: UUID):
    """Stream a document's file as an attachment (forced download + nosniff; the file id is resolved
    from the owned Document, never the client)."""
    stored, chunks = commands.open_document_file(employee_id, document_id)
    safe_name = stored.name.replace('"', "").replace("\n", "").replace("\r", "")
    response = StreamingHttpResponse(chunks, content_type=stored.mime or "application/octet-stream")
    response["Content-Disposition"] = f'attachment; filename="{safe_name}"'
    response["X-Content-Type-Options"] = "nosniff"
    return response


@router.delete(
    "/employees/{employee_id}/documents/{document_id}",
    auth=perm("hr.document.manage"),
    response={204: None},
)
def remove_document(request, employee_id: UUID, document_id: UUID):
    """Remove a document."""
    commands.remove_document(employee_id, document_id, request.auth.id)
    return Status(204, None)


@router.get(
    "/documents/expiring", auth=perm("hr.document.read"), response=list[DocumentOut]
)
def documents_expiring(request, within_days: int | None = None):
    """Documents expiring within `within_days` of today; default from the HR expiry setting."""
    if within_days is None:
        within_days = int(settings.get_value("hr", "document_expiry_alert_days"))
    return [
        DocumentOut.of(d) for d in queries.expiring_documents(within_days, date.today())
    ]


@router.get("/leave-types", auth=perm("hr.config.read"), response=list[LeaveTypeOut])
def list_leave_types(request):
    """Every leave type, ordered by name."""
    return [LeaveTypeOut.of(lt) for lt in queries.list_leave_types()]


@router.post("/leave-types", auth=perm("hr.settings.manage"), response={201: LeaveTypeOut})
def create_leave_type(request, data: LeaveTypeIn):
    """Create a leave type; `code` must be unique (409)."""
    leave_type = commands.create_leave_type(data, actor_id=request.auth.id)
    return Status(201, leave_type)


@router.patch(
    "/leave-types/{leave_type_id}", auth=perm("hr.settings.manage"), response=LeaveTypeOut
)
def update_leave_type(request, leave_type_id: UUID, data: LeaveTypePatch):
    """Edit a leave type; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_leave_type(leave_type_id, changes, actor_id=request.auth.id)


@router.get("/calendars", auth=perm("hr.config.read"), response=list[CalendarOut])
def list_calendars(request):
    """Every work calendar, ordered by name."""
    return [CalendarOut.of(c) for c in queries.list_calendars()]


@router.post("/calendars", auth=perm("hr.settings.manage"), response={201: CalendarOut})
def create_calendar(request, data: CalendarIn):
    """Create a work calendar; `code` must be unique (409); weekends default to Sat/Sun."""
    calendar = commands.create_calendar(data, actor_id=request.auth.id)
    return Status(201, calendar)


@router.patch("/calendars/{calendar_id}", auth=perm("hr.settings.manage"), response=CalendarOut)
def update_calendar(request, calendar_id: UUID, data: CalendarPatch):
    """Edit a calendar; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_calendar(calendar_id, changes, actor_id=request.auth.id)


@router.get(
    "/calendars/{calendar_id}/holidays",
    auth=perm("hr.config.read"),
    response=list[HolidayOut],
)
def list_holidays(request, calendar_id: UUID):
    """A calendar's holidays, ordered by date."""
    return [HolidayOut.of(h) for h in queries.list_holidays(calendar_id)]


@router.post(
    "/calendars/{calendar_id}/holidays",
    auth=perm("hr.settings.manage"),
    response={201: HolidayOut},
)
def add_holiday(request, calendar_id: UUID, data: HolidayIn):
    """Add a holiday to a calendar; 404 if the calendar doesn't exist, 409 on duplicate date."""
    return Status(201, commands.add_holiday(calendar_id, data, request.auth.id))


@router.delete(
    "/calendars/{calendar_id}/holidays/{holiday_id}",
    auth=perm("hr.settings.manage"),
    response={204: None},
)
def remove_holiday(request, calendar_id: UUID, holiday_id: UUID):
    """Remove a holiday belonging to the calendar."""
    commands.remove_holiday(calendar_id, holiday_id, request.auth.id)
    return Status(204, None)


@router.get("/policies", auth=authenticated, response=list[HrPolicyOut])
def list_policies(request, active_only: bool = False):
    """Every policy, optionally filtered to active only; any authenticated member may read."""
    return [HrPolicyOut.of(p) for p in queries.list_policies(active_only=active_only)]


@router.post("/policies", auth=perm("hr.settings.manage"), response={201: HrPolicyOut})
def create_policy(request, data: HrPolicyIn):
    """Create a policy; `code` must be unique (409)."""
    policy = commands.create_policy(data, actor_id=request.auth.id)
    return Status(201, policy)


@router.patch("/policies/{policy_id}", auth=perm("hr.settings.manage"), response=HrPolicyOut)
def update_policy(request, policy_id: UUID, data: HrPolicyPatch):
    """Edit a policy; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_policy(policy_id, changes, request.auth.id)


@router.post("/policies/{policy_id}/ack", auth=authenticated, response=PolicyAckOut)
def ack_policy(request, policy_id: UUID):
    """Acknowledge a policy for the caller's own employee record; idempotent per version."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        raise HttpError(404, "not an employee")
    ack = commands.acknowledge_policy(policy_id, employee.id, request.auth.id)
    return PolicyAckOut.of(ack)


@router.get(
    "/policies/{policy_id}/acks", auth=perm("hr.employee.read"), response=list[PolicyAckOut]
)
def list_policy_acks(request, policy_id: UUID):
    """Every acknowledgement recorded for a policy."""
    return [PolicyAckOut.of(a) for a in queries.list_acks(policy_id=policy_id)]


@router.get("/me/policy-acks", auth=authenticated, response=list[PolicyAckOut])
def my_policy_acks(request):
    """The caller's own policy acknowledgements (ESS), so My profile can show true acked state; empty
    when the caller isn't an employee."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        return []
    return [PolicyAckOut.of(a) for a in queries.list_acks(employee_id=employee.id)]


@router.get(
    "/checklist-templates",
    auth=perm("hr.checklist.manage"),
    response=list[ChecklistTemplateOut],
)
def list_checklist_templates(request, trigger: str | None = None):
    """Every checklist template, optionally filtered by trigger."""
    return [
        ChecklistTemplateOut.of(t) for t in queries.list_checklist_templates(trigger=trigger)
    ]


@router.post(
    "/checklist-templates",
    auth=perm("hr.checklist.manage"),
    response={201: ChecklistTemplateOut},
)
def create_checklist_template(request, data: ChecklistTemplateIn):
    """Create a checklist template."""
    template = commands.create_checklist_template(data, actor_id=request.auth.id)
    return Status(201, template)


@router.patch(
    "/checklist-templates/{template_id}",
    auth=perm("hr.checklist.manage"),
    response=ChecklistTemplateOut,
)
def update_checklist_template(request, template_id: UUID, data: ChecklistTemplatePatch):
    """Edit a checklist template; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    return commands.update_checklist_template(template_id, changes, actor_id=request.auth.id)


@router.get(
    "/checklist-templates/{template_id}/items",
    auth=perm("hr.checklist.manage"),
    response=list[ChecklistTemplateItemOut],
)
def list_template_items(request, template_id: UUID):
    """A checklist template's items, ordered by order."""
    return [ChecklistTemplateItemOut.of(i) for i in queries.list_template_items(template_id)]


@router.post(
    "/checklist-templates/{template_id}/items",
    auth=perm("hr.checklist.manage"),
    response={201: ChecklistTemplateItemOut},
)
def add_template_item(request, template_id: UUID, data: ChecklistTemplateItemIn):
    """Add an item to a checklist template; 404 if the template doesn't exist."""
    return Status(201, commands.add_template_item(template_id, data, request.auth.id))


@router.delete(
    "/checklist-templates/{template_id}/items/{item_id}",
    auth=perm("hr.checklist.manage"),
    response={204: None},
)
def remove_template_item(request, template_id: UUID, item_id: UUID):
    """Remove an item belonging to the checklist template."""
    commands.remove_template_item(template_id, item_id, request.auth.id)
    return Status(204, None)


@router.post(
    "/checklists/{run_id}/items/{item_id}/complete",
    auth=perm("hr.checklist.manage"),
    response=ChecklistItemOut,
)
def complete_checklist_item(request, run_id: UUID, item_id: UUID):
    """Mark a checklist run's item done; completing the last item flips the run to done."""
    return commands.complete_checklist_item(run_id, item_id, request.auth.id)


@router.get("/me/checklists", auth=authenticated, response=list[ChecklistRunOut])
def my_checklists(request):
    """The caller's own checklist runs with items (ESS); empty when the caller isn't an employee."""
    employee = queries.employee_for_user(request.auth.id)
    if employee is None:
        return []
    return [ChecklistRunOut.of(r) for r in queries.list_checklist_runs(employee.id)]


@router.post(
    "/me/checklists/{run_id}/items/{item_id}/complete", auth=authenticated, response=ChecklistItemOut
)
def complete_my_checklist_item(request, run_id: UUID, item_id: UUID):
    """Complete an item on the caller's OWN checklist run (ESS) — no hr.checklist.manage needed. 404
    (not 403) when the run isn't the caller's, so it never discloses another employee's run."""
    employee = queries.employee_for_user(request.auth.id)
    item = queries.get_run_item(run_id, item_id) if employee else None
    if item is None or item.run.employee_id != employee.id:
        raise HttpError(404, "checklist item not found")
    return commands.complete_checklist_item(run_id, item_id, request.auth.id)


def _has(request, code: str) -> bool:
    return iam.has_permission(iam_cache.cached_permissions_for(request.auth.id), code)


@router.post("/leave", auth=perm("hr.leave.request"), response={201: LeaveRequestOut})
def create_leave(request, data: LeaveRequestIn):
    """Request leave for the caller's own employee, or on behalf of another with manage rights."""
    if data.employee_id is not None:
        if not _has(request, "hr.employee.manage"):
            raise HttpError(403, "cannot request leave on behalf of another employee")
    else:
        employee = queries.employee_for_user(request.auth.id)
        if employee is None:
            raise HttpError(404, "not an employee")
        data = data.model_copy(update={"employee_id": employee.id})
    return Status(201, commands.create_leave(data, request.auth.id))


@router.get("/leave", auth=authenticated, response=list[LeaveRequestOut])
def list_leave(request, employee_id: UUID | None = None, status: str | None = None):
    """Own requests for a plain requester; all requests (optionally filtered) for read_all."""
    if not (
        _has(request, "hr.leave.request")
        or _has(request, "hr.leave.approve")
        or _has(request, "hr.leave.read_all")
    ):
        raise HttpError(403, "Missing permission hr.leave.request")
    if _has(request, "hr.leave.read_all"):
        requests = queries.list_leave_requests(employee_id=employee_id, status=status)
    elif employee := queries.employee_for_user(request.auth.id):
        requests = queries.list_leave_requests(employee_id=employee.id, status=status)
    else:
        requests = []
    return [LeaveRequestOut.of(r) for r in requests]


@router.post("/leave/{request_id}/cancel", auth=authenticated, response=LeaveRequestOut)
def cancel_leave(request, request_id: UUID):
    """Cancel a request: own request (hr.leave.request) or any (hr.leave.approve/read_all)."""
    can_manage = _has(request, "hr.leave.approve") or _has(request, "hr.leave.read_all")
    can_request = _has(request, "hr.leave.request")
    if not (can_manage or can_request):
        raise HttpError(403, "Missing permission hr.leave.request")
    req = queries.get_leave_request(request_id)
    if req is None:
        raise HttpError(404, "leave request not found")
    if not can_manage:
        own = queries.employee_for_user(request.auth.id)
        if own is None or req.employee_id != own.id:
            raise HttpError(404, "leave request not found")
    return commands.cancel_leave(request_id, request.auth.id)


@router.post("/leave/accrual", auth=perm("hr.settings.manage"), response=AccrualRunOut)
def run_accrual(request, data: AccrualRunIn):
    """Run one period's accrual for a leave type across active employees; idempotent."""
    granted = commands.run_accrual(
        data.leave_type_id, data.period_key, data.as_of, request.auth.id
    )
    return AccrualRunOut(granted=granted)


@router.get("/leave/accrual-runs", auth=perm("hr.settings.manage"), response=list[AccrualRunRowOut])
def list_accrual_runs(request):
    """History of accrual runs, newest first."""
    return [AccrualRunRowOut.of(r) for r in queries.list_accrual_runs()]


@router.get("/leave/balances", auth=authenticated, response=list[LeaveBalanceOut])
def list_balances(request, employee_id: UUID | None = None, year: int | None = None):
    """Own balances for a plain requester; all balances (optionally filtered) for read_all."""
    if not (
        _has(request, "hr.leave.request")
        or _has(request, "hr.leave.approve")
        or _has(request, "hr.leave.read_all")
    ):
        raise HttpError(403, "Missing permission hr.leave.request")
    if _has(request, "hr.leave.read_all"):
        balances = queries.list_balances(employee_id=employee_id, year=year)
    elif employee := queries.employee_for_user(request.auth.id):
        balances = queries.list_balances(employee_id=employee.id, year=year)
    else:
        balances = []
    return [LeaveBalanceOut.of(b) for b in balances]


@router.get("/cases", auth=perm("hr.case.read"), response=list[CaseOut])
def list_cases(request, employee_id: UUID | None = None, status: str | None = None):
    """Cases, optionally filtered; caller holds `hr.case.read` so `notes` is included."""
    cases = queries.list_cases(employee_id=employee_id, status=status)
    return [CaseOut.of(c, include_notes=True) for c in cases]


@router.post("/cases", auth=perm("hr.case.manage"), response={201: CaseOut})
def open_case(request, data: CaseIn):
    """Open an HR case; `notes` is only echoed back if the caller also holds `hr.case.read`."""
    case = commands.open_case(data, request.auth.id)
    return Status(201, CaseOut.of(case, include_notes=_has(request, "hr.case.read")))


@router.patch("/cases/{case_id}", auth=perm("hr.case.manage"), response=CaseOut)
def update_case(request, case_id: UUID, data: CasePatch):
    """Edit a case; omitted fields are left unchanged."""
    changes = data.model_dump(exclude_unset=True)
    case = commands.update_case(case_id, changes, request.auth.id)
    return CaseOut.of(case, include_notes=_has(request, "hr.case.read"))


@router.post("/cases/{case_id}/close", auth=perm("hr.case.manage"), response=CaseOut)
def close_case(request, case_id: UUID):
    """Close a case, stamping `closed_at`."""
    case = commands.close_case(case_id, request.auth.id)
    return CaseOut.of(case, include_notes=_has(request, "hr.case.read"))


@router.get("/probation-ending", auth=perm("hr.employee.read"), response=list[ProbationRowOut])
def probation_ending(request, within_days: int = 30):
    """Active employees whose probation ends within `within_days` of today."""
    return [
        ProbationRowOut.of(e) for e in queries.probation_ending(within_days, date.today())
    ]


@router.get(
    "/reports/headcount", auth=perm("hr.report.read"), response=list[HeadcountRowOut]
)
def headcount_report(request, group_by: str = "status"):
    """Employee counts grouped by status, org_unit, or position."""
    if group_by not in {"status", "org_unit", "position"}:
        raise commands.HrError(f"invalid group_by {group_by!r}", 422)
    return [HeadcountRowOut(**row) for row in queries.headcount(group_by)]


@router.get("/reports/turnover", auth=perm("hr.report.read"), response=TurnoverOut)
def turnover_report(request, start: date, end: date):
    """Hires and terminations with dates falling within `[start, end]`."""
    return TurnoverOut(**queries.turnover(start, end))


@router.get("/reports/tenure", auth=perm("hr.report.read"), response=TenureOut)
def tenure_report(request):
    """Active-employee tenure: count, average days since hire, and bucket breakdown."""
    return TenureOut(**queries.tenure(date.today()))


@router.get(
    "/reports/leave-utilization",
    auth=perm("hr.report.read"),
    response=list[LeaveUtilizationRowOut],
)
def leave_utilization_report(request, year: int | None = None):
    """Per leave type: current balance and approved days taken, for `year` (default: this year)."""
    return [
        LeaveUtilizationRowOut(**row)
        for row in queries.leave_utilization(year if year is not None else date.today().year)
    ]
