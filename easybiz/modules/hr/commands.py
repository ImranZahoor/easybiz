from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from easybiz.core.api.refs import label_users
from easybiz.core.audit import service as audit
from easybiz.core.contracts import LeaveCheck
from easybiz.core.errors import DomainError
from easybiz.core.events import service as events
from easybiz.core.files import service as files
from easybiz.core.iam import service as iam
from easybiz.core.org import service as org
from easybiz.core.settings import service as settings
from easybiz.core.workflow import service as workflow
from easybiz.modules.hr import queries
from easybiz.modules.hr.enums import (
    AccrualPeriod,
    CaseStatus,
    ChecklistItemStatus,
    ChecklistRunStatus,
    CustomFieldKind,
    EmployeeStatus,
    EmploymentEventKind,
    LeaveStatus,
)
from easybiz.modules.hr.models import (
    AccrualGrant,
    AccrualRun,
    Cadre,
    Calendar,
    Case,
    ChecklistItem,
    ChecklistRun,
    ChecklistTemplate,
    ChecklistTemplateItem,
    Contract,
    CustomField,
    Document,
    DocumentKind,
    Education,
    Employee,
    EmployeeBankAccount,
    EmploymentEvent,
    Experience,
    Holiday,
    Grade,
    LeaveBalance,
    LeaveRequest,
    LeaveType,
    Policy,
    PolicyAck,
    Position,
)
from easybiz.modules.hr.types import (
    CalendarIn,
    CalendarOut,
    CaseIn,
    ChecklistItemOut,
    ChecklistTemplateIn,
    ChecklistTemplateItemIn,
    ChecklistTemplateItemOut,
    ChecklistTemplateOut,
    ContractIn,
    ContractOut,
    CreateEmployeeParams,
    DocumentIn,
    DocumentOut,
    EducationIn,
    EducationOut,
    EmployeeOut,
    ExperienceIn,
    ExperienceOut,
    HolidayIn,
    HolidayOut,
    HrPolicyIn,
    HrPolicyOut,
    LeaveRequestIn,
    LeaveRequestOut,
    LeaveTypeIn,
    LeaveTypeOut,
)


class HrError(DomainError):
    """An HR domain-rule violation (maps to its HTTP status via the API handler)."""


def _assert_department(org_unit_id) -> None:
    """An employee is assigned to a department-kind org node. `org.get_unit` 404s if missing."""
    unit = org.get_unit(org_unit_id)
    if unit.kind != "department":
        raise HrError("org unit must be a department", 422)


def create_grade(code: str, name: str, *, level: int = 0, description: str = "", actor_id: UUID) -> Grade:
    """Create a grade; `code` must be unique and is immutable thereafter."""
    if queries.grade_code_exists(code):
        raise HrError(f"grade code {code!r} already exists", 409)
    grade = Grade.objects.create(code=code, name=name, level=level, description=description)
    audit.record(actor_id, "hr.grade.created", entity="grade", entity_id=str(grade.id))
    return grade


def update_grade(grade_id: UUID, changes: dict, *, actor_id: UUID) -> Grade:
    """Edit a grade. `code` is immutable — other modules reference it by value — so a code change
    is rejected; name/level/description/is_active are editable."""
    grade = queries.get_grade(grade_id)
    if grade is None:
        raise HrError("grade not found", 404)
    if "code" in changes and changes["code"] != grade.code:
        raise HrError("grade code cannot be changed; create a new grade and repoint positions", 422)
    fields = [f for f in ("name", "level", "description", "is_active") if f in changes]
    for field in fields:
        setattr(grade, field, changes[field])
    if fields:
        grade.save(update_fields=fields)
    audit.record(actor_id, "hr.grade.updated", entity="grade", entity_id=str(grade.id))
    return grade


def create_cadre(code: str, name: str, *, description: str = "", actor_id: UUID) -> Cadre:
    """Create a cadre / job family; `code` must be unique."""
    if queries.cadre_code_exists(code):
        raise HrError(f"cadre code {code!r} already exists", 409)
    cadre = Cadre.objects.create(code=code, name=name, description=description)
    audit.record(actor_id, "hr.cadre.created", entity="cadre", entity_id=str(cadre.id))
    return cadre


def update_cadre(cadre_id: UUID, changes: dict, *, actor_id: UUID) -> Cadre:
    """Edit a cadre; `code` is editable (nothing references it by value) but stays unique."""
    cadre = queries.get_cadre(cadre_id)
    if cadre is None:
        raise HrError("cadre not found", 404)
    code = changes.get("code")
    if code and code != cadre.code and queries.cadre_code_exists(code):
        raise HrError(f"cadre code {code!r} already exists", 409)
    fields = [f for f in ("code", "name", "description", "is_active") if f in changes]
    for field in fields:
        setattr(cadre, field, changes[field])
    if fields:
        cadre.save(update_fields=fields)
    audit.record(actor_id, "hr.cadre.updated", entity="cadre", entity_id=str(cadre.id))
    return cadre


def create_document_kind(name: str, *, actor_id: UUID) -> DocumentKind:
    """Create a document kind; `name` is trimmed and must be unique."""
    name = name.strip()
    if queries.document_kind_name_exists(name):
        raise HrError(f"document kind {name!r} already exists", 409)
    kind = DocumentKind.objects.create(name=name)
    audit.record(actor_id, "hr.document_kind.created", entity="document_kind", entity_id=str(kind.id))
    return kind


def update_document_kind(kind_id: UUID, changes: dict, *, actor_id: UUID) -> DocumentKind:
    """Edit a document kind; `name` is trimmed and stays unique."""
    kind = queries.get_document_kind(kind_id)
    if kind is None:
        raise HrError("document kind not found", 404)
    if "name" in changes:
        changes["name"] = changes["name"].strip()
    name = changes.get("name")
    if name and name != kind.name and queries.document_kind_name_exists(name):
        raise HrError(f"document kind {name!r} already exists", 409)
    fields = [f for f in ("name", "is_active") if f in changes]
    for field in fields:
        setattr(kind, field, changes[field])
    if fields:
        kind.save(update_fields=fields)
    audit.record(actor_id, "hr.document_kind.updated", entity="document_kind", entity_id=str(kind.id))
    return kind


def create_position(
    title: str,
    grade_id: UUID | None = None,
    *,
    cadre_id: UUID | None = None,
    code: str | None = None,
    description: str = "",
    actor_id: UUID,
) -> Position:
    """Create a position; `code`, if given, must be unique."""
    if code and queries.position_code_exists(code):
        raise HrError(f"position code {code!r} already exists", 409)
    if grade_id and queries.get_grade(grade_id) is None:
        raise HrError("grade not found", 422)
    if cadre_id and queries.get_cadre(cadre_id) is None:
        raise HrError("cadre not found", 422)
    position = Position.objects.create(
        title=title, code=code, grade_id=grade_id, cadre_id=cadre_id, description=description
    )
    audit.record(actor_id, "hr.position.created", entity="position", entity_id=str(position.id))
    return position


def update_position(position_id: UUID, changes: dict, actor_id: UUID) -> Position:
    """Edit a position; only keys present in `changes` are touched."""
    position = queries.get_position(position_id)
    if position is None:
        raise HrError("position not found", 404)
    code = changes.get("code")
    if code and code != position.code and queries.position_code_exists(code):
        raise HrError(f"position code {code!r} already exists", 409)
    if changes.get("grade_id") and queries.get_grade(changes["grade_id"]) is None:
        raise HrError("grade not found", 422)
    if changes.get("cadre_id") and queries.get_cadre(changes["cadre_id"]) is None:
        raise HrError("cadre not found", 422)
    fields = [f for f in ("title", "code", "grade_id", "cadre_id", "description", "is_active") if f in changes]
    for field in fields:
        setattr(position, field, changes[field])
    if fields:
        position.save(update_fields=fields)
    audit.record(actor_id, "hr.position.updated", entity="position", entity_id=str(position.id))
    # Re-fetch so the serialized response reflects the new grade (setting grade_id via attname does
    # not refresh the select_related grade relation cached by get_position).
    return queries.get_position(position.id)


def create_custom_field(
    key: str,
    label: str,
    kind: str,
    options: list | None = None,
    *,
    required: bool = False,
    employee_editable: bool = False,
    actor_id: UUID,
) -> CustomField:
    """Register a custom field; `key` must be unique (409), `kind` must be a known type (422)."""
    if queries.custom_field_key_exists(key):
        raise HrError(f"custom field key {key!r} already exists", 409)
    try:
        CustomFieldKind(kind)
    except ValueError:
        raise HrError(f"invalid custom field kind {kind!r}", 422) from None
    field = CustomField.objects.create(
        key=key,
        label=label,
        kind=kind,
        options=options or [],
        required=required,
        employee_editable=employee_editable,
    )
    audit.record(actor_id, "hr.customfield.created", entity="customfield", entity_id=str(field.id))
    return field


def _is_iso_date(value) -> bool:
    if not isinstance(value, str):
        return False
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _matches_kind(value, field: CustomField) -> bool:
    kind = field.kind
    if kind == CustomFieldKind.STRING:
        return isinstance(value, str)
    if kind == CustomFieldKind.NUMBER:
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if kind == CustomFieldKind.BOOLEAN:
        return isinstance(value, bool)
    if kind == CustomFieldKind.DATE:
        return _is_iso_date(value)
    if kind == CustomFieldKind.ENUM:
        return value in field.options
    return False


def validate_custom(values: dict) -> None:
    """Validate employee custom-field values against the registry; raises HrError(422)."""
    if not values:
        return
    fields = {f.key: f for f in queries.list_custom_fields()}
    for key, value in values.items():
        field = fields.get(key)
        if field is None:
            raise HrError(f"unregistered custom field {key!r}", 422)
        if not _matches_kind(value, field):
            raise HrError(f"custom field {key!r} has the wrong type for {field.kind!r}", 422)


def _employee_out(employee: Employee) -> EmployeeOut:
    """Serialize an employee; `user_id` labels from core users, `manager_id` from employees."""
    labels: dict[str, str] = {}
    if employee.user_id:
        labels.update(label_users([employee.user_id]))
    if employee.manager_id:
        labels.update(queries.employee_labels([employee.manager_id]))
    return EmployeeOut.of(employee, labels)


def _resolve_position(position_id) -> Position | None:
    if position_id is None:
        return None
    position = queries.get_position(position_id)
    if position is None:
        raise HrError("position not found", 404)
    return position


def create_employee(params: CreateEmployeeParams) -> EmployeeOut:
    """Create an employee; `employee_no` and a live `user_id` link must each be unique (409)."""
    validate_custom(params.custom)
    if queries.employee_no_exists(params.employee_no):
        raise HrError(f"employee_no {params.employee_no!r} already exists", 409)
    if params.user_id and queries.user_id_in_use(params.user_id):
        raise HrError("user is already linked to an employee", 409)
    if params.org_unit_id is not None:
        _assert_department(params.org_unit_id)
    position = _resolve_position(params.position_id)
    fields = params.model_dump(exclude={"actor_id", "position_id"})
    if fields.get("probation_end") is None:
        probation_days = int(settings.get_value("hr", "probation_period_days") or 0)
        if probation_days > 0:
            fields["probation_end"] = fields["hire_date"] + timedelta(days=probation_days)
    with transaction.atomic():
        employee = Employee.objects.create(position=position, **fields)
        if employee.user_id:
            # System grant (actor_perms unset bypasses the assign-escalation guard): only ever the
            # minimal ESS role, so hr_employee must stay non-sensitive (leave.request + config.read).
            iam.add_user_role(employee.user_id, "hr_employee", actor_id=params.actor_id)
        grant_hire_leave(employee)
        audit.record(
            params.actor_id, "hr.employee.created", entity="employee", entity_id=str(employee.id)
        )
        events.publish(
            "hr.employee.hired",
            {
                "employee_id": str(employee.id),
                "user_id": str(employee.user_id) if employee.user_id else None,
            },
            producer="hr",
        )
    return _employee_out(employee)


def update_employee(employee_id: UUID, changes: dict, actor_id: UUID) -> EmployeeOut:
    """Edit an employee; only keys present in `changes` are touched."""
    if "custom" in changes:
        validate_custom(changes["custom"])
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    employee_no = changes.get("employee_no")
    if (
        employee_no
        and employee_no != employee.employee_no
        and queries.employee_no_exists(employee_no)
    ):
        raise HrError(f"employee_no {employee_no!r} already exists", 409)
    new_user_id = changes.get("user_id")
    if (
        new_user_id
        and new_user_id != employee.user_id
        and queries.user_id_in_use(new_user_id)
    ):
        raise HrError("user is already linked to an employee", 409)
    # Validate only a real change to a new node. The detail form resends org_unit_id on every save,
    # so re-sending the employee's current node (even one re-typed off department) must not 422.
    if "org_unit_id" in changes and changes["org_unit_id"] not in (None, employee.org_unit_id):
        _assert_department(changes["org_unit_id"])

    old_org_unit_id = employee.org_unit_id
    old_position_id = employee.position_id
    old_user_id = employee.user_id
    old_national_id = employee.national_id

    update_fields: list[str] = []
    if "position_id" in changes:
        employee.position = _resolve_position(changes["position_id"])
        update_fields.append("position")
    for field, value in changes.items():
        if field == "position_id":
            continue
        setattr(employee, field, value)
        update_fields.append(field)

    if update_fields:
        today = date.today()
        with transaction.atomic():
            employee.save(update_fields=[*update_fields, "updated_at"])
            if new_user_id and new_user_id != old_user_id:
                iam.add_user_role(new_user_id, "hr_employee", actor_id=actor_id)
            if "org_unit_id" in changes and changes["org_unit_id"] != old_org_unit_id:
                log_employment_event(
                    employee,
                    EmploymentEventKind.TRANSFERRED,
                    today,
                    from_value=str(old_org_unit_id) if old_org_unit_id else "",
                    to_value=str(employee.org_unit_id) if employee.org_unit_id else "",
                    actor_id=actor_id,
                )
            if "position_id" in changes and employee.position_id != old_position_id:
                log_employment_event(
                    employee,
                    EmploymentEventKind.PROMOTED,
                    today,
                    from_value=str(old_position_id) if old_position_id else "",
                    to_value=str(employee.position_id) if employee.position_id else "",
                    actor_id=actor_id,
                )
            audit.record(
                actor_id, "hr.employee.updated", entity="employee", entity_id=str(employee.id)
            )
            events.publish(
                "hr.employee.updated",
                {
                    "employee_id": str(employee.id),
                    "user_id": str(employee.user_id) if employee.user_id else None,
                },
                producer="hr",
            )
            if "national_id" in changes and changes["national_id"] != old_national_id:
                events.publish(
                    "hr.employee.payment_details_changed",
                    {
                        "employee_id": str(employee.id),
                        "user_id": str(employee.user_id) if employee.user_id else None,
                    },
                    producer="hr",
                )
    return _employee_out(employee)


def _publish_payment_details_changed(employee) -> None:
    events.publish(
        "hr.employee.payment_details_changed",
        {
            "employee_id": str(employee.id),
            "user_id": str(employee.user_id) if employee.user_id else None,
        },
        producer="hr",
    )


def _get_employee_or_404(employee_id: UUID) -> Employee:
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    return employee


def _get_bank_account_or_404(account_id: UUID) -> EmployeeBankAccount:
    account = EmployeeBankAccount.objects.filter(id=account_id).select_related("employee").first()
    if account is None:
        raise HrError("bank account not found", 404)
    return account


def add_bank_account(employee_id: UUID, data: dict, *, actor_id: UUID) -> EmployeeBankAccount:
    employee = _get_employee_or_404(employee_id)
    if data.get("is_primary") and employee.bank_accounts.filter(is_primary=True).exists():
        raise HrError("employee already has a primary bank account", 409)
    with transaction.atomic():
        account = EmployeeBankAccount.objects.create(employee=employee, **data)
        audit.record(actor_id, "hr.bankaccount.added", entity="bankaccount", entity_id=str(account.id))
        _publish_payment_details_changed(employee)
    return account


def update_bank_account(account_id: UUID, changes: dict, *, actor_id: UUID) -> EmployeeBankAccount:
    account = _get_bank_account_or_404(account_id)
    if changes.get("is_primary") and account.employee.bank_accounts.filter(is_primary=True).exclude(id=account.id).exists():
        raise HrError("employee already has a primary bank account", 409)
    with transaction.atomic():
        for field, value in changes.items():
            setattr(account, field, value)
        account.save()
        audit.record(actor_id, "hr.bankaccount.updated", entity="bankaccount", entity_id=str(account.id))
        _publish_payment_details_changed(account.employee)
    return account


def remove_bank_account(account_id: UUID, *, actor_id: UUID) -> None:
    account = _get_bank_account_or_404(account_id)
    employee = account.employee
    with transaction.atomic():
        account.delete()
        audit.record(actor_id, "hr.bankaccount.removed", entity="bankaccount", entity_id=str(account_id))
        _publish_payment_details_changed(employee)


def approve_bank_account(account_id: UUID, *, actor_id: UUID) -> EmployeeBankAccount:
    account = _get_bank_account_or_404(account_id)
    with transaction.atomic():
        account.is_approved = True
        account.approved_by = actor_id
        account.approved_at = timezone.now()
        account.save(update_fields=["is_approved", "approved_by", "approved_at", "updated_at"])
        audit.record(actor_id, "hr.bankaccount.approved", entity="bankaccount", entity_id=str(account.id))
        _publish_payment_details_changed(account.employee)
    return account


def update_own_profile(
    employee_id: UUID, changes: dict, custom: dict | None, actor_id: UUID
) -> EmployeeOut:
    """ESS self-edit: safe contact-field `changes` plus employee-editable `custom` keys only."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    update_fields = []
    for field, value in changes.items():
        if value is None:
            continue
        setattr(employee, field, value)
        update_fields.append(field)
    if custom is not None:
        fields = {f.key: f for f in queries.list_custom_fields()}
        for key in custom:
            field = fields.get(key)
            if field is None or not field.employee_editable:
                raise HrError(f"custom field {key!r} is not employee-editable", 422)
        validate_custom(custom)
        employee.custom = {**employee.custom, **custom}
        update_fields.append("custom")
    if update_fields:
        employee.save(update_fields=[*update_fields, "updated_at"])
        audit.record(
            actor_id, "hr.employee.self_updated", entity="employee", entity_id=str(employee.id)
        )
    return _employee_out(employee)


def log_employment_event(
    employee: Employee,
    kind: EmploymentEventKind,
    effective_date: date,
    *,
    from_value: str = "",
    to_value: str = "",
    note: str = "",
    actor_id: UUID | None = None,
) -> EmploymentEvent:
    """Append a history row to an employee's employment-event timeline."""
    return EmploymentEvent.objects.create(
        employee=employee,
        kind=kind,
        effective_date=effective_date,
        from_value=from_value,
        to_value=to_value,
        note=note,
        actor_id=actor_id,
    )


def terminate_employee(
    employee_id: UUID, effective_date: date, actor_id: UUID, note: str = ""
) -> EmployeeOut:
    """Terminate an employee; terminating an already-terminated employee is a 409."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    if employee.status == EmployeeStatus.TERMINATED.value:
        raise HrError("employee is already terminated", 409)
    with transaction.atomic():
        employee.status = EmployeeStatus.TERMINATED.value
        employee.termination_date = effective_date
        employee.save(update_fields=["status", "termination_date", "updated_at"])
        log_employment_event(
            employee,
            EmploymentEventKind.TERMINATED,
            effective_date,
            note=note,
            actor_id=actor_id,
        )
        audit.record(
            actor_id, "hr.employee.terminated", entity="employee", entity_id=str(employee.id)
        )
        events.publish(
            "hr.employee.terminated",
            {
                "employee_id": str(employee.id),
                "user_id": str(employee.user_id) if employee.user_id else None,
                "effective_date": effective_date.isoformat(),
            },
            producer="hr",
        )
    return _employee_out(employee)


def clear_user_link(user_id: UUID) -> None:
    """Clear a removed member's employee link; the employee row is kept (idempotent)."""
    Employee.objects.filter(user_id=user_id).update(user_id=None)


def add_education(employee_id: UUID, params: EducationIn) -> EducationOut:
    """Add an education record to an employee's profile."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    education = Education.objects.create(employee=employee, **params.model_dump())
    return EducationOut.of(education)


def update_education(employee_id: UUID, edu_id: UUID, changes: dict) -> EducationOut:
    """Edit an education record belonging to the employee; only keys in `changes` are touched."""
    education = queries.get_education(employee_id, edu_id)
    if education is None:
        raise HrError("education record not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(education, field, value)
    if fields:
        education.save(update_fields=fields)
    return EducationOut.of(education)


def remove_education(employee_id: UUID, edu_id: UUID) -> None:
    """Remove an education record belonging to the employee."""
    education = queries.get_education(employee_id, edu_id)
    if education is None:
        raise HrError("education record not found", 404)
    education.delete()


def add_contract(employee_id: UUID, params: ContractIn, actor_id: UUID) -> ContractOut:
    """Add an employment contract to an employee."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    contract = Contract.objects.create(employee=employee, **params.model_dump())
    audit.record(actor_id, "hr.contract.created", entity="contract", entity_id=str(contract.id))
    return ContractOut.of(contract)


def update_contract(
    employee_id: UUID, contract_id: UUID, changes: dict, actor_id: UUID
) -> ContractOut:
    """Edit a contract belonging to the employee; only keys in `changes` are touched."""
    contract = queries.get_contract(employee_id, contract_id)
    if contract is None:
        raise HrError("contract not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(contract, field, value)
    if fields:
        contract.save(update_fields=fields)
        audit.record(
            actor_id, "hr.contract.updated", entity="contract", entity_id=str(contract.id)
        )
    return ContractOut.of(contract)


def remove_contract(employee_id: UUID, contract_id: UUID, actor_id: UUID) -> None:
    """Remove a contract belonging to the employee."""
    contract = queries.get_contract(employee_id, contract_id)
    if contract is None:
        raise HrError("contract not found", 404)
    contract.delete()
    audit.record(actor_id, "hr.contract.deleted", entity="contract", entity_id=str(contract_id))


def add_document(employee_id: UUID, params: DocumentIn, actor_id: UUID) -> DocumentOut:
    """Add a document to an employee."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    document = Document.objects.create(employee=employee, **params.model_dump())
    audit.record(actor_id, "hr.document.created", entity="document", entity_id=str(document.id))
    return DocumentOut.of(document)


def update_document(
    employee_id: UUID, document_id: UUID, changes: dict, actor_id: UUID
) -> DocumentOut:
    """Edit a document belonging to the employee; only keys in `changes` are touched."""
    document = queries.get_document(employee_id, document_id)
    if document is None:
        raise HrError("document not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(document, field, value)
    if fields:
        document.save(update_fields=fields)
        audit.record(
            actor_id, "hr.document.updated", entity="document", entity_id=str(document.id)
        )
    return DocumentOut.of(document)


def remove_document(employee_id: UUID, document_id: UUID, actor_id: UUID) -> None:
    """Remove a document belonging to the employee."""
    document = queries.get_document(employee_id, document_id)
    if document is None:
        raise HrError("document not found", 404)
    document.delete()
    audit.record(actor_id, "hr.document.deleted", entity="document", entity_id=str(document_id))


def attach_document_file(employee_id: UUID, document_id: UUID, upload, actor_id: UUID) -> DocumentOut:
    """Store an uploaded file for a document and point its `file_ref` at it."""
    document = queries.get_document(employee_id, document_id)
    if document is None:
        raise HrError("document not found", 404)
    stored = files.store(
        upload,
        name=upload.name,
        mime=upload.content_type or "application/octet-stream",
        owner_module="hr",
        owner_type="document",
        owner_id=document.id,
        created_by=actor_id,
    )
    document.file_ref = str(stored.id)
    document.save(update_fields=["file_ref"])
    audit.record(actor_id, "hr.document.file_uploaded", entity="document", entity_id=str(document_id))
    return DocumentOut.of(document)


def open_document_file(employee_id: UUID, document_id: UUID):
    """The stored file + a byte-chunk iterator for a document the employee owns; 404 if no file.
    The file id is resolved from the owned Document (never a raw client id)."""
    document = queries.get_document(employee_id, document_id)
    if document is None or not document.file_ref:
        raise HrError("document file not found", 404)
    return files.open(UUID(document.file_ref))


def set_employee_photo(employee_id: UUID, upload, actor_id: UUID) -> EmployeeOut:
    """Store an uploaded image as the employee's profile photo; rejects non-image uploads (415)."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    mime = upload.content_type or ""
    if not mime.startswith("image/"):
        raise HrError("photo must be an image", 415)
    stored = files.store(
        upload, name=upload.name, mime=mime,
        owner_module="hr", owner_type="photo", owner_id=employee.id, created_by=actor_id,
    )
    employee.photo_ref = str(stored.id)
    employee.save(update_fields=["photo_ref", "updated_at"])
    audit.record(actor_id, "hr.employee.photo_set", entity="employee", entity_id=str(employee_id))
    return _employee_out(employee)


def open_employee_photo(employee_id: UUID):
    """The employee's photo file + a byte-chunk iterator; 404 if none. The file id is resolved from
    the Employee record (never a raw client id)."""
    employee = queries.get_employee(employee_id)
    if employee is None or not employee.photo_ref:
        raise HrError("photo not found", 404)
    return files.open(UUID(employee.photo_ref))


def open_case(params: CaseIn, actor_id: UUID) -> Case:
    """Open an HR case against an employee."""
    employee = queries.get_employee(params.employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    case = Case.objects.create(
        employee=employee,
        kind=params.kind,
        subject=params.subject,
        notes=params.notes,
        opened_by=actor_id,
    )
    audit.record(actor_id, "hr.case.opened", entity="case", entity_id=str(case.id))
    return case


def update_case(case_id: UUID, changes: dict, actor_id: UUID) -> Case:
    """Edit a case; only keys in `changes` are touched."""
    case = queries.get_case(case_id)
    if case is None:
        raise HrError("case not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(case, field, value)
    if "status" in changes:
        if case.status == CaseStatus.CLOSED.value and case.closed_at is None:
            case.closed_at = timezone.now()
            fields.append("closed_at")
        elif case.status == CaseStatus.OPEN.value and case.closed_at is not None:
            case.closed_at = None
            fields.append("closed_at")
    if fields:
        case.save(update_fields=fields)
        audit.record(actor_id, "hr.case.updated", entity="case", entity_id=str(case.id))
    return case


def close_case(case_id: UUID, actor_id: UUID) -> Case:
    """Close a case, stamping `closed_at`."""
    case = queries.get_case(case_id)
    if case is None:
        raise HrError("case not found", 404)
    case.status = CaseStatus.CLOSED.value
    case.closed_at = timezone.now()
    case.save(update_fields=["status", "closed_at"])
    audit.record(actor_id, "hr.case.closed", entity="case", entity_id=str(case.id))
    return case


def add_experience(employee_id: UUID, params: ExperienceIn) -> ExperienceOut:
    """Add a work-experience record to an employee's profile."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    experience = Experience.objects.create(employee=employee, **params.model_dump())
    return ExperienceOut.of(experience)


def update_experience(employee_id: UUID, exp_id: UUID, changes: dict) -> ExperienceOut:
    """Edit a work-experience record of the employee; only keys in `changes` are touched."""
    experience = queries.get_experience(employee_id, exp_id)
    if experience is None:
        raise HrError("experience record not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(experience, field, value)
    if fields:
        experience.save(update_fields=fields)
    return ExperienceOut.of(experience)


def remove_experience(employee_id: UUID, exp_id: UUID) -> None:
    """Remove a work-experience record belonging to the employee."""
    experience = queries.get_experience(employee_id, exp_id)
    if experience is None:
        raise HrError("experience record not found", 404)
    experience.delete()


def create_leave_type(params: LeaveTypeIn, *, actor_id: UUID) -> LeaveTypeOut:
    """Create a leave type; `code` must be unique (409)."""
    if queries.leave_type_code_exists(params.code):
        raise HrError(f"leave type code {params.code!r} already exists", 409)
    leave_type = LeaveType.objects.create(**params.model_dump())
    audit.record(
        actor_id, "hr.leavetype.created", entity="leavetype", entity_id=str(leave_type.id)
    )
    return LeaveTypeOut.of(leave_type)


def update_leave_type(leave_type_id: UUID, changes: dict, *, actor_id: UUID) -> LeaveTypeOut:
    """Edit a leave type; only keys present in `changes` are touched."""
    leave_type = queries.get_leave_type(leave_type_id)
    if leave_type is None:
        raise HrError("leave type not found", 404)
    code = changes.get("code")
    if code and code != leave_type.code and queries.leave_type_code_exists(code):
        raise HrError(f"leave type code {code!r} already exists", 409)
    fields = list(changes)
    for field, value in changes.items():
        setattr(leave_type, field, value)
    if fields:
        leave_type.save(update_fields=fields)
        audit.record(
            actor_id, "hr.leavetype.updated", entity="leavetype", entity_id=str(leave_type.id)
        )
    return LeaveTypeOut.of(leave_type)


def create_calendar(params: CalendarIn, *, actor_id: UUID) -> CalendarOut:
    """Create a work calendar; `code` must be unique (409); defaults weekends to Sat/Sun."""
    if queries.calendar_code_exists(params.code):
        raise HrError(f"calendar code {params.code!r} already exists", 409)
    weekend_days = params.weekend_days if params.weekend_days is not None else [5, 6]
    calendar = Calendar.objects.create(
        code=params.code,
        name=params.name,
        is_default=params.is_default,
        weekend_days=weekend_days,
    )
    audit.record(
        actor_id, "hr.calendar.created", entity="calendar", entity_id=str(calendar.id)
    )
    return CalendarOut.of(calendar)


def update_calendar(calendar_id: UUID, changes: dict, *, actor_id: UUID) -> CalendarOut:
    """Edit a calendar; only keys present in `changes` are touched."""
    calendar = queries.get_calendar(calendar_id)
    if calendar is None:
        raise HrError("calendar not found", 404)
    code = changes.get("code")
    if code and code != calendar.code and queries.calendar_code_exists(code):
        raise HrError(f"calendar code {code!r} already exists", 409)
    fields = list(changes)
    for field, value in changes.items():
        setattr(calendar, field, value)
    if fields:
        calendar.save(update_fields=fields)
        audit.record(
            actor_id, "hr.calendar.updated", entity="calendar", entity_id=str(calendar.id)
        )
    return CalendarOut.of(calendar)


def add_holiday(calendar_id: UUID, params: HolidayIn, actor_id: UUID) -> HolidayOut:
    """Add a holiday to a calendar; the (calendar, date) pair must be unique (409)."""
    calendar = queries.get_calendar(calendar_id)
    if calendar is None:
        raise HrError("calendar not found", 404)
    if queries.holiday_date_exists(calendar_id, params.date):
        raise HrError(f"holiday on {params.date} already exists", 409)
    holiday = Holiday.objects.create(calendar=calendar, **params.model_dump())
    audit.record(actor_id, "hr.holiday.created", entity="holiday", entity_id=str(holiday.id))
    return HolidayOut.of(holiday)


def remove_holiday(calendar_id: UUID, holiday_id: UUID, actor_id: UUID) -> None:
    """Remove a holiday belonging to the calendar."""
    holiday = queries.get_holiday(calendar_id, holiday_id)
    if holiday is None:
        raise HrError("holiday not found", 404)
    holiday.delete()
    audit.record(actor_id, "hr.holiday.deleted", entity="holiday", entity_id=str(holiday_id))


def create_policy(params: HrPolicyIn, *, actor_id: UUID) -> HrPolicyOut:
    """Create a policy; `code` must be unique (409)."""
    if queries.policy_code_exists(params.code):
        raise HrError(f"policy code {params.code!r} already exists", 409)
    policy = Policy.objects.create(**params.model_dump())
    audit.record(actor_id, "hr.policy.created", entity="policy", entity_id=str(policy.id))
    return HrPolicyOut.of(policy)


def update_policy(policy_id: UUID, changes: dict, actor_id: UUID) -> HrPolicyOut:
    """Edit a policy; only keys present in `changes` are touched."""
    policy = queries.get_policy(policy_id)
    if policy is None:
        raise HrError("policy not found", 404)
    code = changes.get("code")
    if code and code != policy.code and queries.policy_code_exists(code):
        raise HrError(f"policy code {code!r} already exists", 409)
    fields = list(changes)
    for field, value in changes.items():
        setattr(policy, field, value)
    if fields:
        policy.save(update_fields=fields)
        audit.record(
            actor_id, "hr.policy.updated", entity="policy", entity_id=str(policy.id)
        )
    return HrPolicyOut.of(policy)


def acknowledge_policy(policy_id: UUID, employee_id: UUID, actor_id: UUID) -> PolicyAck:
    """Record the employee's ack of the policy's current version; idempotent per version."""
    policy = queries.get_policy(policy_id)
    if policy is None:
        raise HrError("policy not found", 404)
    ack, _ = PolicyAck.objects.get_or_create(
        policy=policy, employee_id=employee_id, version=policy.version
    )
    audit.record(
        actor_id, "hr.policy.acknowledged", entity="policyack", entity_id=str(ack.id)
    )
    return ack


def create_checklist_template(
    params: ChecklistTemplateIn, *, actor_id: UUID
) -> ChecklistTemplateOut:
    """Create a checklist template (onboarding/offboarding)."""
    template = ChecklistTemplate.objects.create(**params.model_dump())
    audit.record(
        actor_id, "hr.checklisttemplate.created", entity="checklisttemplate",
        entity_id=str(template.id),
    )
    return ChecklistTemplateOut.of(template)


def update_checklist_template(
    template_id: UUID, changes: dict, *, actor_id: UUID
) -> ChecklistTemplateOut:
    """Edit a checklist template; only keys present in `changes` are touched."""
    template = queries.get_checklist_template(template_id)
    if template is None:
        raise HrError("checklist template not found", 404)
    fields = list(changes)
    for field, value in changes.items():
        setattr(template, field, value)
    if fields:
        template.save(update_fields=fields)
        audit.record(
            actor_id, "hr.checklisttemplate.updated", entity="checklisttemplate",
            entity_id=str(template.id),
        )
    return ChecklistTemplateOut.of(template)


def add_template_item(
    template_id: UUID, params: ChecklistTemplateItemIn, actor_id: UUID
) -> ChecklistTemplateItemOut:
    """Add an ordered item to a checklist template."""
    template = queries.get_checklist_template(template_id)
    if template is None:
        raise HrError("checklist template not found", 404)
    item = ChecklistTemplateItem.objects.create(template=template, **params.model_dump())
    audit.record(
        actor_id, "hr.checklistitem.created", entity="checklistitem", entity_id=str(item.id)
    )
    return ChecklistTemplateItemOut.of(item)


def remove_template_item(template_id: UUID, item_id: UUID, actor_id: UUID) -> None:
    """Remove an item belonging to the checklist template."""
    item = queries.get_template_item(template_id, item_id)
    if item is None:
        raise HrError("checklist item not found", 404)
    item.delete()
    audit.record(
        actor_id, "hr.checklistitem.deleted", entity="checklistitem", entity_id=str(item_id)
    )


def spawn_checklist_runs(
    employee_id: UUID, trigger: str, actor_id: UUID | None = None
) -> list[ChecklistRun]:
    """One run per active template of `trigger` for the employee; idempotent, no crash if gone."""
    employee = queries.get_employee(employee_id)
    if employee is None:
        return []
    runs: list[ChecklistRun] = []
    with transaction.atomic():
        for template in queries.active_templates_for(trigger):
            if queries.run_exists(employee_id, template.id):
                continue
            run = ChecklistRun.objects.create(
                employee=employee, template=template, trigger=trigger
            )
            ChecklistItem.objects.bulk_create(
                ChecklistItem(
                    run=run,
                    order=ti.order,
                    label=ti.label,
                    assignee_role=ti.assignee_role,
                )
                for ti in queries.list_template_items(template.id)
            )
            audit.record(
                actor_id, "hr.checklistrun.spawned", entity="checklistrun", entity_id=str(run.id)
            )
            runs.append(run)
    return runs


def complete_checklist_item(run_id: UUID, item_id: UUID, actor_id: UUID) -> ChecklistItemOut:
    """Mark a run's item done; 404 if not found (scoped to the run), 409 if already done."""
    item = queries.get_run_item(run_id, item_id)
    if item is None:
        raise HrError("checklist item not found", 404)
    if item.status == ChecklistItemStatus.DONE.value:
        raise HrError("item already completed", 409)
    with transaction.atomic():
        item.status = ChecklistItemStatus.DONE.value
        item.completed_by = actor_id
        item.completed_at = timezone.now()
        item.save(update_fields=["status", "completed_by", "completed_at"])
        run = item.run
        all_done = not run.items.exclude(status=ChecklistItemStatus.DONE.value).exists()
        run.status = (
            ChecklistRunStatus.DONE.value if all_done else ChecklistRunStatus.OPEN.value
        )
        run.save(update_fields=["status"])
        audit.record(
            actor_id, "hr.checklistitem.completed", entity="checklistitem", entity_id=str(item.id)
        )
    return ChecklistItemOut.of(item)


class HrBuiltinLeaveValidator:
    """HR's own LeaveValidator contribution: terminated/type/days, self-approval, balance."""

    def validate(self, check: LeaveCheck) -> list[str]:
        issues: list[str] = []
        if check.phase == "request":
            employee = queries.get_employee(check.employee_id)
            if employee is not None and employee.status == EmployeeStatus.TERMINATED.value:
                issues.append("employee is terminated")
            lt = queries.leave_type_by_code(check.leave_type_code)
            if lt is None or not lt.is_active:
                issues.append("leave type unavailable")
            if check.working_days <= 0:
                issues.append("no working days in range")
            if queries.overlapping_requests(check.employee_id, check.start_date, check.end_date):
                issues.append("overlaps an existing leave request")
        elif check.phase == "approve":
            if check.actor_id is not None and check.actor_id == check.employee_user_id:
                issues.append("approver cannot be the requester")
            lt = queries.leave_type_by_code(check.leave_type_code)
            if lt is not None and lt.paid and not lt.allow_negative:
                bal = queries.get_balance(check.employee_id, lt.id, check.start_date.year)
                current = bal.balance if bal else Decimal("0")
                if current - check.working_days < 0:
                    issues.append("insufficient leave balance")
        return issues


def run_leave_validators(check: LeaveCheck) -> None:
    """Fan a leave check out to every enabled contributor; raise HrError(422) if any object."""
    from easybiz.core.kernel import extensions

    issues = [m for v in extensions.contributors("hr.leave_validators") for m in v.validate(check)]
    if issues:
        raise HrError("; ".join(issues), 422)


def _balance_for(employee_id: UUID, leave_type_id: UUID, year: int) -> LeaveBalance:
    """The employee's balance row for (leave_type, year), created at 0 if absent."""
    balance, _ = LeaveBalance.objects.get_or_create(
        employee_id=employee_id,
        leave_type_id=leave_type_id,
        year=year,
        defaults={"balance": Decimal("0")},
    )
    return balance


def _grant_days(employee_id, leave_type_id, year: int, amount, period_key: str) -> bool:
    """Idempotent leave grant: credit `amount` once per (balance, period_key). Returns whether it
    granted; no-op (False) if amount <= 0 or already granted for that balance+period."""
    if amount <= 0:
        return False
    balance = _balance_for(employee_id, leave_type_id, year)
    if queries.grant_exists(balance.id, period_key):
        return False
    balance.balance += amount
    balance.save(update_fields=["balance"])
    AccrualGrant.objects.create(balance=balance, period_key=period_key, amount=amount)
    return True


def grant_probation_completions(as_of: date) -> int:
    """Once per employee, top them up to the full annual entitlement for every active paid annual
    leave type when their probation has ended, accounting for any probation allowance already
    granted. Keyed on the hire year so it is one-time (not re-granted each calendar year) and is
    equivalent to what an off-probation hire already received. Idempotent; returns grants made."""
    granted = 0
    annual_types = [
        lt for lt in queries.list_leave_types()
        if lt.is_active and lt.paid and lt.accrual_period == AccrualPeriod.ANNUAL.value
    ]
    for employee in queries.list_active(as_of):
        if employee.probation_end is None or employee.probation_end >= as_of:
            continue
        year = employee.hire_date.year
        for lt in annual_types:
            balance = _balance_for(employee.id, lt.id, year)
            already = AccrualGrant.objects.filter(
                balance_id=balance.id, period_key=f"probation:{year}"
            ).aggregate(s=Sum("amount"))["s"] or Decimal("0")
            if _grant_days(employee.id, lt.id, year, lt.accrual_rate - already, f"entitlement:{year}"):
                granted += 1
    return granted


def renew_annual_leave(as_of: date) -> int:
    """Refresh each active employee's paid annual entitlement for as_of's year, carrying unused days
    from the prior year up to carryover_cap and capping the total at max_balance. Skips the hire
    year (covered by the hire/completion grant). Idempotent per (employee, type, year); returns the
    number of balances renewed."""
    year = as_of.year
    annual_types = [
        lt for lt in queries.list_leave_types()
        if lt.is_active and lt.paid and lt.accrual_period == AccrualPeriod.ANNUAL.value
    ]
    renewed = 0
    for employee in queries.list_active(as_of):
        if employee.hire_date.year >= year:
            continue
        for lt in annual_types:
            balance = _balance_for(employee.id, lt.id, year)
            if queries.grant_exists(balance.id, f"renewal:{year}"):
                continue
            prior = queries.get_balance(employee.id, lt.id, year - 1)
            prior_remaining = prior.balance if prior else Decimal("0")
            cap = lt.carryover_cap if lt.carryover_cap is not None else Decimal("0")
            carryover = max(Decimal("0"), min(prior_remaining, cap))
            target = carryover + lt.accrual_rate
            new_balance = min(target, lt.max_balance) if lt.max_balance is not None else target
            delta = new_balance - balance.balance
            balance.balance = new_balance
            balance.save(update_fields=["balance"])
            AccrualGrant.objects.create(balance=balance, period_key=f"renewal:{year}", amount=delta)
            renewed += 1
    return renewed


def grant_hire_leave(employee) -> None:
    """On hire, grant each active paid leave type's probation allowance (on probation) or its full
    annual entitlement (not on probation), idempotently."""
    year = employee.hire_date.year
    on_probation = employee.probation_end is not None and employee.probation_end >= date.today()
    for lt in queries.list_leave_types():
        if not (lt.is_active and lt.paid):
            continue
        if on_probation:
            _grant_days(employee.id, lt.id, year, lt.probation_allowance, f"probation:{year}")
        elif lt.accrual_period == AccrualPeriod.ANNUAL.value:
            _grant_days(employee.id, lt.id, year, lt.accrual_rate, f"entitlement:{year}")


def _apply_approval(leave_request: LeaveRequest, actor_id: UUID | None) -> None:
    """Approve-phase validate, debit the balance, mark approved, audit, publish the event once."""
    check = LeaveCheck(
        employee_id=leave_request.employee_id,
        employee_user_id=leave_request.employee.user_id,
        leave_type_code=leave_request.leave_type.code,
        start_date=leave_request.start_date,
        end_date=leave_request.end_date,
        working_days=leave_request.working_days,
        phase="approve",
        actor_id=actor_id,
    )
    run_leave_validators(check)
    if leave_request.leave_type.paid:
        balance = _balance_for(
            leave_request.employee_id, leave_request.leave_type_id, leave_request.start_date.year
        )
        balance.balance -= leave_request.working_days
        balance.save(update_fields=["balance"])
    leave_request.status = LeaveStatus.APPROVED.value
    leave_request.decided_by = actor_id
    leave_request.decided_at = timezone.now()
    leave_request.save(update_fields=["status", "decided_by", "decided_at"])
    audit.record(
        actor_id, "hr.leave.approved", entity="leaverequest", entity_id=str(leave_request.id)
    )
    events.publish(
        "hr.leave.approved",
        {
            "request_id": str(leave_request.id),
            "employee_id": str(leave_request.employee_id),
            "user_id": (
                str(leave_request.employee.user_id) if leave_request.employee.user_id else None
            ),
            "leave_type_code": leave_request.leave_type.code,
            "start_date": leave_request.start_date.isoformat(),
            "end_date": leave_request.end_date.isoformat(),
            "working_days": str(leave_request.working_days),
        },
        producer="hr",
    )


def create_leave(params: LeaveRequestIn, actor_id: UUID) -> LeaveRequestOut:
    """Create a leave request; auto-approves immediately when the type skips approval."""
    employee = queries.get_employee(params.employee_id)
    if employee is None:
        raise HrError("employee not found", 404)
    leave_type = queries.leave_type_by_code(params.leave_type_code)
    if leave_type is None:
        raise HrError("leave type unavailable", 422)
    calendar = queries.default_calendar() or Calendar(weekend_days=[])
    working_days = queries.working_days(
        calendar, params.start_date, params.end_date, params.start_half, params.end_half
    )
    check = LeaveCheck(
        employee_id=employee.id,
        employee_user_id=employee.user_id,
        leave_type_code=params.leave_type_code,
        start_date=params.start_date,
        end_date=params.end_date,
        working_days=working_days,
        phase="request",
        actor_id=actor_id,
    )
    run_leave_validators(check)
    with transaction.atomic():
        leave_request = LeaveRequest.objects.create(
            employee=employee,
            leave_type=leave_type,
            start_date=params.start_date,
            end_date=params.end_date,
            start_half=params.start_half,
            end_half=params.end_half,
            working_days=working_days,
            reason=params.reason,
        )
        audit.record(
            actor_id, "hr.leave.requested", entity="leaverequest", entity_id=str(leave_request.id)
        )
        if not leave_type.requires_approval:
            _apply_approval(leave_request, actor_id=None)
        else:
            # An unlinked employee (no user) has no submitter identity: the manager chain
            # can't be resolved, so routing falls back to the hr_manager role — never the
            # filing admin's chain. A null submitter excludes nobody from SoD, which is fine
            # since the subject has no login to self-approve with.
            workflow.submit(
                "hr.leave",
                entity_type="hr.leave",
                entity_id=leave_request.id,
                submitted_by=employee.user_id,
                context={
                    "working_days": float(working_days),
                    "start_date": params.start_date.isoformat(),
                    "end_date": params.end_date.isoformat(),
                    "leave_type_code": leave_type.code,
                    "employee_name": employee.display_label,
                },
            )
    return LeaveRequestOut.of(leave_request)


def cancel_leave(request_id: UUID, actor_id: UUID) -> LeaveRequestOut:
    """Cancel a request; credits its working days back to the balance if it was approved."""
    leave_request = queries.get_leave_request(request_id)
    if leave_request is None:
        raise HrError("leave request not found", 404)
    if leave_request.status in (LeaveStatus.REJECTED.value, LeaveStatus.CANCELLED.value):
        raise HrError("leave request cannot be cancelled", 409)
    prior_status = leave_request.status
    with transaction.atomic():
        if leave_request.status == LeaveStatus.APPROVED.value and leave_request.leave_type.paid:
            balance = _balance_for(
                leave_request.employee_id,
                leave_request.leave_type_id,
                leave_request.start_date.year,
            )
            balance.balance += leave_request.working_days
            balance.save(update_fields=["balance"])
        leave_request.status = LeaveStatus.CANCELLED.value
        leave_request.decided_by = actor_id
        leave_request.decided_at = timezone.now()
        leave_request.save(update_fields=["status", "decided_by", "decided_at"])
        audit.record(
            actor_id, "hr.leave.cancelled", entity="leaverequest", entity_id=str(leave_request.id)
        )
        events.publish(
            "hr.leave.cancelled",
            {
                "request_id": str(leave_request.id),
                "employee_id": str(leave_request.employee_id),
                "user_id": (
                    str(leave_request.employee.user_id) if leave_request.employee.user_id else None
                ),
                "leave_type_code": leave_request.leave_type.code,
                "start_date": leave_request.start_date.isoformat(),
                "end_date": leave_request.end_date.isoformat(),
                "working_days": str(leave_request.working_days),
                "prior_status": prior_status,
            },
            producer="hr",
        )
    return LeaveRequestOut.of(leave_request)


def run_accrual(leave_type_id: UUID, period_key: str, as_of: date, actor_id: UUID) -> int:
    """Credit one period's accrual to every active employee's balance; idempotent per period."""
    leave_type = queries.get_leave_type(leave_type_id)
    if leave_type is None:
        raise HrError("leave type not found", 404)
    year = as_of.year
    granted = 0
    with transaction.atomic():
        for employee in queries.list_active(as_of):
            if employee.probation_end is not None and employee.probation_end >= as_of:
                continue
            balance = _balance_for(employee.id, leave_type.id, year)
            if queries.grant_exists(balance.id, period_key):
                continue
            target = balance.balance + leave_type.accrual_rate
            new_balance = (
                min(target, leave_type.max_balance)
                if leave_type.max_balance is not None
                else target
            )
            delta = new_balance - balance.balance
            balance.balance = new_balance
            balance.save(update_fields=["balance"])
            AccrualGrant.objects.create(balance=balance, period_key=period_key, amount=delta)
            granted += 1
        AccrualRun.objects.create(
            leave_type=leave_type,
            period_key=period_key,
            as_of=as_of,
            granted=granted,
            actor_id=actor_id,
        )
        audit.record(
            actor_id,
            "hr.leave.accrual_run",
            entity="leavetype",
            entity_id=str(leave_type.id),
            after={"period_key": period_key, "as_of": as_of.isoformat(), "granted": granted},
        )
    return granted
