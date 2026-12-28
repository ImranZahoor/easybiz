import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  DataGrid,
  DateField,
  DetailList,
  DialogFooter,
  EmptyState,
  Field,
  Input,
  PageLayout,
  SectionHeading,
  Select,
  SidePanel,
  Spinner,
  StatusChip,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextArea,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import type { CaseOut, ChecklistRunOut, ContractKind, ContractOut, CustomFieldOut, DocumentOut, EducationOut, ExperienceOut, LeaveRequestOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { flattenTree } from '../org/orgAdmin'
import { buildCustomPayload, dateToIso } from './employeeForm'
import { GENDERS, PK_REGIONS, citiesForRegion, countryOptions, withCurrent } from './geoData'
import { useLeaveTypes } from './leaveTypeAdmin'
import { triggerLabel } from './checklistForm'
import { caseKindLabel, caseStatusLabel } from './caseForm'
import { formatLeaveDateRange, formatWorkingDays, leaveTypeName } from './leaveInboxForm'
import { useCustomFields, useEmployees, useOrgUnits, usePositions } from './employeeAdmin'
import {
  useAddContract,
  useAddDocument,
  useAddEducation,
  useAddExperience,
  useContracts,
  useDocuments,
  useEducation,
  useEmployee,
  useEmployeeHistory,
  useExperience,
  useRemoveContract,
  useRemoveDocument,
  useRemoveEducation,
  useRemoveExperience,
  useTerminateEmployee,
  useUpdateContract,
  useUpdateDocument,
  useUpdateEducation,
  useUpdateEmployee,
  useUpdateExperience,
  useUsers,
  useEmployeeChecklists,
  useEmployeeLeave,
  useEmployeeCases,
} from './employeeDetailAdmin'
import {
  CONTRACT_KIND_OPTIONS,
  contractEndLabel,
  contractKindLabel,
  customValueDisplay,
  dateRangeLabel,
  employeeFullName,
  formatEmployeeDate,
  formatWeeklyHours,
  historyDetailLine,
  historyKindLabel,
  parseIsoDate,
  probationLabel,
  qualificationLabel,
} from './employeeDetailForm'
import { downloadDocumentFile, pickFile, uploadDocumentFile } from './documentFiles'
import { uploadEmployeePhoto, useEmployeePhotoUrl } from './employeePhoto'

const NONE = '' // the "unset" sentinel for org unit/position/manager Selects

type ContractPanelState = { mode: 'add' } | { mode: 'edit'; contract: ContractOut } | null
type EducationPanelState = { mode: 'add' } | { mode: 'edit'; item: EducationOut } | null
type ExperiencePanelState = { mode: 'add' } | { mode: 'edit'; item: ExperienceOut } | null
type DocumentPanelState = { mode: 'add' } | { mode: 'edit'; document: DocumentOut } | null

interface ProfileEditForm {
  first_name: string
  last_name: string
  middle_name: string
  preferred_name: string
  date_of_birth: Date | null
  gender: string
  nationality: string
  email: string
  personal_email: string
  phone: string
  phone_alt: string
  address_line1: string
  address_line2: string
  city: string
  region: string
  postal_code: string
  country_code: string
  emergency_name: string
  emergency_phone: string
  emergency_relationship: string
  org_unit_id: string
  position_id: string
  manager_id: string
  user_id: string
  hire_date: Date | null
  probation_end: Date | null
  bank_ref: string
  custom: Record<string, unknown>
}

type EditSection = 'identity' | 'contact' | 'emergency' | 'bank' | 'account' | 'custom' | 'job'

const SECTION_TITLE: Record<EditSection, string> = {
  identity: 'Identity',
  contact: 'Contact',
  emergency: 'Emergency contact',
  bank: 'Bank and other',
  account: 'Account & access',
  custom: 'Custom fields',
  job: 'Job & placement',
}

const SECTION_KEYS: Record<EditSection, string[]> = {
  identity: ['first_name', 'last_name', 'middle_name', 'preferred_name', 'date_of_birth', 'gender', 'nationality'],
  contact: ['email', 'personal_email', 'phone', 'phone_alt', 'address_line1', 'address_line2', 'city', 'region', 'postal_code', 'country_code'],
  emergency: ['emergency_name', 'emergency_phone', 'emergency_relationship'],
  bank: ['bank_ref'],
  account: ['user_id'],
  custom: ['custom'],
  job: ['position_id', 'org_unit_id', 'manager_id', 'hire_date', 'probation_end'],
}

const EMPTY_PROFILE_FORM: ProfileEditForm = {
  first_name: '',
  last_name: '',
  middle_name: '',
  preferred_name: '',
  date_of_birth: null,
  gender: '',
  nationality: '',
  email: '',
  personal_email: '',
  phone: '',
  phone_alt: '',
  address_line1: '',
  address_line2: '',
  city: '',
  region: '',
  postal_code: '',
  country_code: '',
  emergency_name: '',
  emergency_phone: '',
  emergency_relationship: '',
  org_unit_id: NONE,
  position_id: NONE,
  manager_id: NONE,
  user_id: NONE,
  hire_date: null,
  probation_end: null,
  bank_ref: '',
  custom: {},
}

/**
 * Employee detail (admin/manager view of ANY employee): Profile / Employment / Education and
 * experience / Documents tabs, plus read-only oversight tabs — Checklists (this employee's runs),
 * Leave (gated on hr.leave.read_all), Cases (gated on hr.case.read). The *actions* live elsewhere:
 * approvals in Leave inbox / My team, case editing on the Cases screen, self-service (request leave,
 * complete own checklist item) in My HR — these tabs don't duplicate those. Employment is the
 * default tab: contracts, a history timeline, and an employment summary card. Documents is a
 * per-employee list (kind/name/issued/expiry/file reference) feeding the Compliance dashboard's
 * cross-employee expiring-documents view; each document can carry an uploaded file (stored via
 * core.files) with Upload/Replace + Download actions. A terminated employee is shown read-only — Terminate and every
 * Edit/Add/Remove action disappear, per the terminated-employee read-only decision.
 *
 * A 404 from `GetEmployee` is handled upstream: the shared `queryClient` throws on an initial-load
 * failure, which the route's `errorElement` (`ErrorBoundary`) catches and renders as `NotFound`.
 */
export function EmployeeDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = useAuth()
  const handleMutationError = useMutationErrorHandler()

  const canManageEmployee = hasPermission('hr.employee.manage')
  const canReadContracts = hasPermission('hr.contract.read')
  const canManageContracts = hasPermission('hr.contract.manage')
  const canReadDocuments = hasPermission('hr.document.read')
  const canManageDocuments = hasPermission('hr.document.manage')
  const canReadUsers = hasPermission('core.user.read')
  const canReadAllLeave = hasPermission('hr.leave.read_all')
  const canReadCases = hasPermission('hr.case.read')

  const { data: employee, isLoading, refetch: refetchEmployee } = useEmployee(id)
  const photoUrl = useEmployeePhotoUrl(id, employee?.photo_ref ?? '')
  const { data: historyData, refetch: refetchHistory } = useEmployeeHistory(id)
  const { data: contractsData, refetch: refetchContracts } = useContracts(id, canReadContracts)
  const { data: educationData, refetch: refetchEducation } = useEducation(id)
  const { data: experienceData, refetch: refetchExperience } = useExperience(id)
  const { data: documentsData, refetch: refetchDocuments } = useDocuments(id, canReadDocuments)
  const { data: checklistRunsData } = useEmployeeChecklists(id)
  const { data: employeeLeaveData } = useEmployeeLeave(id, canReadAllLeave)
  const { data: employeeCasesData } = useEmployeeCases(id, canReadCases)
  const { data: leaveTypesData } = useLeaveTypes()
  const { data: positionsData } = usePositions()
  const { data: orgUnitsData } = useOrgUnits()
  const { data: customFieldsData } = useCustomFields()
  const { data: employeesData } = useEmployees()
  const { data: usersData } = useUsers(canReadUsers)

  const updateEmployee = useUpdateEmployee()
  const terminateEmployee = useTerminateEmployee()
  const addContract = useAddContract()
  const updateContract = useUpdateContract()
  const removeContract = useRemoveContract()
  const addEducation = useAddEducation()
  const updateEducation = useUpdateEducation()
  const removeEducation = useRemoveEducation()
  const addExperience = useAddExperience()
  const updateExperience = useUpdateExperience()
  const removeExperience = useRemoveExperience()
  const addDocument = useAddDocument()
  const updateDocument = useUpdateDocument()
  const removeDocument = useRemoveDocument()

  const history = historyData ?? []
  const contracts = contractsData ?? []
  const education = educationData ?? []
  const experience = experienceData ?? []
  const documents = documentsData ?? []
  const checklistRuns = checklistRunsData ?? []
  const employeeLeave = employeeLeaveData ?? []
  const employeeCases = employeeCasesData ?? []
  const leaveTypes = leaveTypesData ?? []
  const positions = positionsData ?? []
  const orgUnitsFlat = useMemo(() => flattenTree(orgUnitsData ?? []), [orgUnitsData])
  const customFields = customFieldsData ?? []
  const employees = employeesData ?? []
  const users = usersData ?? []

  const positionById = useMemo(() => new Map(positions.map((position) => [position.id, position])), [positions])
  const orgUnitById = useMemo(() => new Map(orgUnitsFlat.map(({ unit }) => [unit.id, unit])), [orgUnitsFlat])
  const userEmailById = useMemo(() => new Map(users.map((user) => [user.id, user.email])), [users])

  // Terminate
  const [terminateOpen, setTerminateOpen] = useState(false)
  const [terminateDate, setTerminateDate] = useState<Date | null>(null)
  const [terminateNote, setTerminateNote] = useState('')
  const [terminateConfirm, setTerminateConfirm] = useState('')

  // Profile edit (admin: the full field set)
  const [editSection, setEditSection] = useState<EditSection | null>(null)
  const [editForm, setEditForm] = useState<ProfileEditForm>(EMPTY_PROFILE_FORM)

  // Contracts
  const [contractPanel, setContractPanel] = useState<ContractPanelState>(null)
  const [contractKind, setContractKind] = useState<ContractKind>('permanent')
  const [contractStart, setContractStart] = useState<Date | null>(null)
  const [contractEnd, setContractEnd] = useState<Date | null>(null)
  const [contractHours, setContractHours] = useState('')
  const [contractRemoveConfirm, setContractRemoveConfirm] = useState(false)

  // Education
  const [educationPanel, setEducationPanel] = useState<EducationPanelState>(null)
  const [eduInstitution, setEduInstitution] = useState('')
  const [eduDegree, setEduDegree] = useState('')
  const [eduField, setEduField] = useState('')
  const [eduStart, setEduStart] = useState<Date | null>(null)
  const [eduEnd, setEduEnd] = useState<Date | null>(null)
  const [eduGrade, setEduGrade] = useState('')
  const [eduNotes, setEduNotes] = useState('')
  const [eduRemoveConfirm, setEduRemoveConfirm] = useState(false)

  // Experience
  const [experiencePanel, setExperiencePanel] = useState<ExperiencePanelState>(null)
  const [expEmployer, setExpEmployer] = useState('')
  const [expTitle, setExpTitle] = useState('')
  const [expStart, setExpStart] = useState<Date | null>(null)
  const [expEnd, setExpEnd] = useState<Date | null>(null)
  const [expLocation, setExpLocation] = useState('')
  const [expDescription, setExpDescription] = useState('')
  const [expRemoveConfirm, setExpRemoveConfirm] = useState(false)

  // Documents
  const [documentPanel, setDocumentPanel] = useState<DocumentPanelState>(null)
  const [docKind, setDocKind] = useState('')
  const [docName, setDocName] = useState('')
  const [docIssued, setDocIssued] = useState<Date | null>(null)
  const [docExpiry, setDocExpiry] = useState<Date | null>(null)
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docRemoveConfirm, setDocRemoveConfirm] = useState(false)

  const terminated = employee?.status === 'terminated'
  const canEditProfile = canManageEmployee && !terminated
  const canManageContractRecords = canManageContracts && !terminated
  const canManageRecords = canManageEmployee && !terminated
  const canManageDocumentRecords = canManageDocuments && !terminated
  const canTerminate = canManageEmployee && !terminated

  function openTerminate() {
    setTerminateDate(null)
    setTerminateNote('')
    setTerminateConfirm('')
    setTerminateOpen(true)
  }

  async function handleTerminate() {
    // Function declarations don't inherit the outer `!employee` narrowing (TS can't prove a
    // hoisted declaration isn't invoked before the guard), so each handler re-checks it locally —
    // same pattern as `OrgTree.tsx`'s `handleSave`/`handleRemove` re-checking `!selected`.
    if (!employee || !terminateDate || terminateConfirm !== employeeFullName(employee)) return
    try {
      await terminateEmployee.mutateAsync({
        employeeId: employee.id,
        data: { effective_date: dateToIso(terminateDate)!, note: terminateNote.trim() || undefined },
      })
      await Promise.all([refetchEmployee(), refetchHistory()])
      toast.success('Employee terminated')
      setTerminateOpen(false)
    } catch (error) {
      handleMutationError(error, "Couldn't terminate employee")
    }
  }

  function openSection(section: EditSection) {
    if (!employee) return
    setEditForm({
      first_name: employee.first_name,
      last_name: employee.last_name,
      middle_name: employee.middle_name,
      preferred_name: employee.preferred_name,
      date_of_birth: parseIsoDate(employee.date_of_birth),
      gender: employee.gender,
      nationality: employee.nationality,
      email: employee.email,
      personal_email: employee.personal_email,
      phone: employee.phone,
      phone_alt: employee.phone_alt,
      address_line1: employee.address_line1,
      address_line2: employee.address_line2,
      city: employee.city,
      region: employee.region,
      postal_code: employee.postal_code,
      country_code: employee.country_code,
      emergency_name: employee.emergency_name,
      emergency_phone: employee.emergency_phone,
      emergency_relationship: employee.emergency_relationship,
      org_unit_id: employee.org_unit_id ?? NONE,
      position_id: employee.position_id ?? NONE,
      manager_id: employee.manager_id ?? NONE,
      user_id: employee.user_id ?? NONE,
      hire_date: parseIsoDate(employee.hire_date),
      probation_end: parseIsoDate(employee.probation_end),
      bank_ref: employee.bank_ref,
      custom: { ...employee.custom },
    })
    setEditSection(section)
  }

  function setEditField<K extends keyof ProfileEditForm>(key: K, value: ProfileEditForm[K]) {
    setEditForm((prev) => ({ ...prev, [key]: value }))
  }

  function setEditCustomValue(key: string, value: unknown) {
    setEditForm((prev) => ({ ...prev, custom: { ...prev.custom, [key]: value } }))
  }

  // Region drives the city list; picking a region clears a city that no longer belongs to it.
  function setEditRegion(region: string) {
    setEditForm((prev) => ({
      ...prev,
      region,
      city: citiesForRegion(region).includes(prev.city) ? prev.city : '',
    }))
  }

  // Per-section save guards: Identity needs a name; Job needs a hire date (the column is non-null,
  // so a cleared date would 500 on save). Every other section can always save.
  const canSaveSection =
    editSection === 'identity'
      ? editForm.first_name.trim().length > 0 && editForm.last_name.trim().length > 0
      : editSection === 'job'
        ? editForm.hire_date !== null
        : true

  async function handleSaveSection() {
    if (!employee || !editSection || !canSaveSection) return
    const full: Record<string, unknown> = {
      first_name: editForm.first_name.trim(),
      last_name: editForm.last_name.trim(),
      middle_name: editForm.middle_name,
      preferred_name: editForm.preferred_name,
      date_of_birth: dateToIso(editForm.date_of_birth),
      gender: editForm.gender,
      nationality: editForm.nationality,
      email: editForm.email,
      personal_email: editForm.personal_email,
      phone: editForm.phone,
      phone_alt: editForm.phone_alt,
      address_line1: editForm.address_line1,
      address_line2: editForm.address_line2,
      city: editForm.city,
      region: editForm.region,
      postal_code: editForm.postal_code,
      country_code: editForm.country_code,
      emergency_name: editForm.emergency_name,
      emergency_phone: editForm.emergency_phone,
      emergency_relationship: editForm.emergency_relationship,
      org_unit_id: editForm.org_unit_id || null,
      position_id: editForm.position_id || null,
      manager_id: editForm.manager_id || null,
      user_id: editForm.user_id || null,
      hire_date: dateToIso(editForm.hire_date),
      probation_end: dateToIso(editForm.probation_end),
      bank_ref: editForm.bank_ref,
      custom: buildCustomPayload(customFields, editForm.custom),
    }
    const data = Object.fromEntries(SECTION_KEYS[editSection].map((key) => [key, full[key]]))
    try {
      await updateEmployee.mutateAsync({ employeeId: employee.id, data })
      await refetchEmployee()
      toast.success('Employee updated')
      setEditSection(null)
    } catch (error) {
      handleMutationError(error, "Couldn't update employee")
    }
  }

  // --- Contracts -----------------------------------------------------------------------------

  function openAddContract() {
    setContractKind('permanent')
    setContractStart(null)
    setContractEnd(null)
    setContractHours('')
    setContractRemoveConfirm(false)
    setContractPanel({ mode: 'add' })
  }

  function openEditContract(contract: ContractOut) {
    setContractKind(contract.kind)
    setContractStart(parseIsoDate(contract.start_date))
    setContractEnd(parseIsoDate(contract.end_date))
    setContractHours(contract.weekly_hours ?? '')
    setContractRemoveConfirm(false)
    setContractPanel({ mode: 'edit', contract })
  }

  const canSubmitContract = contractStart !== null && (contractKind !== 'fixed_term' || contractEnd !== null)

  async function handleSaveContract() {
    if (!employee || !canSubmitContract || !contractStart) return
    const data = {
      kind: contractKind,
      start_date: dateToIso(contractStart)!,
      end_date: dateToIso(contractEnd),
      weekly_hours: contractHours.trim() === '' ? null : Number(contractHours),
    }
    try {
      if (contractPanel?.mode === 'edit') {
        await updateContract.mutateAsync({ employeeId: employee.id, contractId: contractPanel.contract.id, data })
      } else {
        await addContract.mutateAsync({ employeeId: employee.id, data })
      }
      await refetchContracts()
      toast.success(contractPanel?.mode === 'edit' ? 'Contract updated' : 'Contract added')
      setContractPanel(null)
    } catch (error) {
      handleMutationError(error, contractPanel?.mode === 'edit' ? "Couldn't update contract" : "Couldn't add contract")
    }
  }

  async function handleRemoveContract() {
    if (!employee || contractPanel?.mode !== 'edit') return
    try {
      await removeContract.mutateAsync({ employeeId: employee.id, contractId: contractPanel.contract.id })
      await refetchContracts()
      toast.success('Contract removed')
      setContractPanel(null)
    } catch (error) {
      handleMutationError(error, "Couldn't remove contract")
    } finally {
      setContractRemoveConfirm(false)
    }
  }

  const contractColumns = useMemo<DataGridColumn<ContractOut>[]>(() => {
    const columns: DataGridColumn<ContractOut>[] = [
      { id: 'kind', header: 'Kind', cell: (contract) => contractKindLabel(contract.kind) },
      { id: 'start', header: 'Start', cell: (contract) => formatEmployeeDate(contract.start_date) },
      { id: 'end', header: 'End', cell: (contract) => contractEndLabel(contract.end_date) },
      {
        id: 'hours',
        header: 'Hours per week',
        align: 'right',
        mono: true,
        cell: (contract) => formatWeeklyHours(contract.weekly_hours),
      },
    ]
    if (canManageContractRecords) {
      columns.push({
        id: 'actions',
        header: '',
        align: 'right',
        cell: (contract) => (
          <Button size="sm" variant="secondary" onClick={() => openEditContract(contract)}>
            Edit
          </Button>
        ),
      })
    }
    return columns
  }, [canManageContractRecords])

  // --- Education -------------------------------------------------------------------------------

  function openAddEducation() {
    setEduInstitution('')
    setEduDegree('')
    setEduField('')
    setEduStart(null)
    setEduEnd(null)
    setEduGrade('')
    setEduNotes('')
    setEduRemoveConfirm(false)
    setEducationPanel({ mode: 'add' })
  }

  function openEditEducation(item: EducationOut) {
    setEduInstitution(item.institution)
    setEduDegree(item.degree)
    setEduField(item.field_of_study)
    setEduStart(parseIsoDate(item.start_date))
    setEduEnd(parseIsoDate(item.end_date))
    setEduGrade(item.grade)
    setEduNotes(item.notes)
    setEduRemoveConfirm(false)
    setEducationPanel({ mode: 'edit', item })
  }

  const canSubmitEducation = eduInstitution.trim().length > 0

  async function handleSaveEducation() {
    if (!employee || !canSubmitEducation) return
    const data = {
      institution: eduInstitution.trim(),
      degree: eduDegree,
      field_of_study: eduField,
      start_date: dateToIso(eduStart),
      end_date: dateToIso(eduEnd),
      grade: eduGrade,
      notes: eduNotes,
    }
    try {
      if (educationPanel?.mode === 'edit') {
        await updateEducation.mutateAsync({ employeeId: employee.id, eduId: educationPanel.item.id, data })
      } else {
        await addEducation.mutateAsync({ employeeId: employee.id, data })
      }
      await refetchEducation()
      toast.success(educationPanel?.mode === 'edit' ? 'Education updated' : 'Education added')
      setEducationPanel(null)
    } catch (error) {
      handleMutationError(error, educationPanel?.mode === 'edit' ? "Couldn't update education" : "Couldn't add education")
    }
  }

  async function handleRemoveEducation() {
    if (!employee || educationPanel?.mode !== 'edit') return
    try {
      await removeEducation.mutateAsync({ employeeId: employee.id, eduId: educationPanel.item.id })
      await refetchEducation()
      toast.success('Education removed')
      setEducationPanel(null)
    } catch (error) {
      handleMutationError(error, "Couldn't remove education")
    } finally {
      setEduRemoveConfirm(false)
    }
  }

  const educationColumns = useMemo<DataGridColumn<EducationOut>[]>(() => {
    const columns: DataGridColumn<EducationOut>[] = [
      { id: 'institution', header: 'Institution', cell: (item) => item.institution },
      { id: 'qualification', header: 'Qualification', cell: (item) => qualificationLabel(item) },
      { id: 'dates', header: 'Dates', cell: (item) => dateRangeLabel(item.start_date, item.end_date) },
    ]
    if (canManageRecords) {
      columns.push({
        id: 'actions',
        header: '',
        align: 'right',
        cell: (item) => (
          <Button size="sm" variant="secondary" onClick={() => openEditEducation(item)}>
            Edit
          </Button>
        ),
      })
    }
    return columns
  }, [canManageRecords])

  // --- Experience -------------------------------------------------------------------------------

  function openAddExperience() {
    setExpEmployer('')
    setExpTitle('')
    setExpStart(null)
    setExpEnd(null)
    setExpLocation('')
    setExpDescription('')
    setExpRemoveConfirm(false)
    setExperiencePanel({ mode: 'add' })
  }

  function openEditExperience(item: ExperienceOut) {
    setExpEmployer(item.employer)
    setExpTitle(item.title)
    setExpStart(parseIsoDate(item.start_date))
    setExpEnd(parseIsoDate(item.end_date))
    setExpLocation(item.location)
    setExpDescription(item.description)
    setExpRemoveConfirm(false)
    setExperiencePanel({ mode: 'edit', item })
  }

  const canSubmitExperience = expEmployer.trim().length > 0

  async function handleSaveExperience() {
    if (!employee || !canSubmitExperience) return
    const data = {
      employer: expEmployer.trim(),
      title: expTitle,
      start_date: dateToIso(expStart),
      end_date: dateToIso(expEnd),
      location: expLocation,
      description: expDescription,
    }
    try {
      if (experiencePanel?.mode === 'edit') {
        await updateExperience.mutateAsync({ employeeId: employee.id, expId: experiencePanel.item.id, data })
      } else {
        await addExperience.mutateAsync({ employeeId: employee.id, data })
      }
      await refetchExperience()
      toast.success(experiencePanel?.mode === 'edit' ? 'Experience updated' : 'Experience added')
      setExperiencePanel(null)
    } catch (error) {
      handleMutationError(
        error,
        experiencePanel?.mode === 'edit' ? "Couldn't update experience" : "Couldn't add experience",
      )
    }
  }

  async function handleRemoveExperience() {
    if (!employee || experiencePanel?.mode !== 'edit') return
    try {
      await removeExperience.mutateAsync({ employeeId: employee.id, expId: experiencePanel.item.id })
      await refetchExperience()
      toast.success('Experience removed')
      setExperiencePanel(null)
    } catch (error) {
      handleMutationError(error, "Couldn't remove experience")
    } finally {
      setExpRemoveConfirm(false)
    }
  }

  const experienceColumns = useMemo<DataGridColumn<ExperienceOut>[]>(() => {
    const columns: DataGridColumn<ExperienceOut>[] = [
      { id: 'company', header: 'Company', cell: (item) => item.employer },
      { id: 'title', header: 'Title', cell: (item) => item.title || '—' },
      { id: 'dates', header: 'Dates', cell: (item) => dateRangeLabel(item.start_date, item.end_date) },
    ]
    if (canManageRecords) {
      columns.push({
        id: 'actions',
        header: '',
        align: 'right',
        cell: (item) => (
          <Button size="sm" variant="secondary" onClick={() => openEditExperience(item)}>
            Edit
          </Button>
        ),
      })
    }
    return columns
  }, [canManageRecords])

  // --- Documents -------------------------------------------------------------------------------

  function changePhoto() {
    pickFile(async (file) => {
      try {
        await uploadEmployeePhoto(id, file)
      } catch (error) {
        handleMutationError(error, "Couldn't upload photo")
        return
      }
      await refetchEmployee()
      toast.success('Photo updated')
    })
  }

  function uploadToDocument(documentId: string) {
    pickFile(async (file) => {
      try {
        await uploadDocumentFile(id, documentId, file)
      } catch (error) {
        handleMutationError(error, "Couldn't upload file")
        return
      }
      await refetchDocuments()
      toast.success('File uploaded')
    })
  }

  async function downloadFromDocument(document: DocumentOut) {
    try {
      await downloadDocumentFile(id, document.id, document.name)
    } catch (error) {
      handleMutationError(error, "Couldn't download file")
    }
  }

  function openAddDocument() {
    setDocKind('')
    setDocName('')
    setDocIssued(null)
    setDocExpiry(null)
    setDocFile(null)
    setDocRemoveConfirm(false)
    setDocumentPanel({ mode: 'add' })
  }

  function openEditDocument(document: DocumentOut) {
    setDocKind(document.kind)
    setDocName(document.name)
    setDocIssued(parseIsoDate(document.issued_date))
    setDocExpiry(parseIsoDate(document.expiry_date))
    setDocFile(null)
    setDocRemoveConfirm(false)
    setDocumentPanel({ mode: 'edit', document })
  }

  const canSubmitDocument = docKind.trim().length > 0 && docName.trim().length > 0

  async function handleSaveDocument() {
    if (!employee || !canSubmitDocument) return
    const data = {
      kind: docKind.trim(),
      name: docName.trim(),
      issued_date: dateToIso(docIssued),
      expiry_date: dateToIso(docExpiry),
    }
    try {
      if (documentPanel?.mode === 'edit') {
        await updateDocument.mutateAsync({ employeeId: employee.id, documentId: documentPanel.document.id, data })
        await refetchDocuments()
        toast.success('Document updated')
        setDocumentPanel(null)
        return
      }
      const created = await addDocument.mutateAsync({ employeeId: employee.id, data })
      // Two calls by design: the record must exist before the file can attach to it. If the upload
      // fails the record is kept — close and let the user retry via the row's "Upload file".
      if (docFile) {
        try {
          await uploadDocumentFile(employee.id, created.id, docFile)
        } catch (uploadError) {
          await refetchDocuments()
          setDocumentPanel(null)
          handleMutationError(uploadError, "Document saved, but the file didn't upload — use Upload file to retry")
          return
        }
      }
      await refetchDocuments()
      toast.success('Document added')
      setDocumentPanel(null)
    } catch (error) {
      handleMutationError(error, documentPanel?.mode === 'edit' ? "Couldn't update document" : "Couldn't add document")
    }
  }

  async function handleRemoveDocument() {
    if (!employee || documentPanel?.mode !== 'edit') return
    try {
      await removeDocument.mutateAsync({ employeeId: employee.id, documentId: documentPanel.document.id })
      await refetchDocuments()
      toast.success('Document removed')
      setDocumentPanel(null)
    } catch (error) {
      handleMutationError(error, "Couldn't remove document")
    } finally {
      setDocRemoveConfirm(false)
    }
  }

  const documentColumns = useMemo<DataGridColumn<DocumentOut>[]>(() => {
    const columns: DataGridColumn<DocumentOut>[] = [
      { id: 'kind', header: 'Kind', cell: (document) => document.kind },
      { id: 'name', header: 'Name', cell: (document) => document.name },
      { id: 'issued', header: 'Issued', cell: (document) => formatEmployeeDate(document.issued_date) },
      { id: 'expires', header: 'Expires', cell: (document) => formatEmployeeDate(document.expiry_date) },
      {
        id: 'file_ref',
        header: 'File',
        cell: (document) =>
          document.file_ref ? (
            <Button size="sm" variant="ghost" onClick={() => void downloadFromDocument(document)}>
              Download
            </Button>
          ) : (
            <span className="text-muted">No file</span>
          ),
      },
    ]
    if (canManageDocumentRecords) {
      columns.push({
        id: 'actions',
        header: '',
        align: 'right',
        cell: (document) => (
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => uploadToDocument(document.id)}>
              {document.file_ref ? 'Replace file' : 'Upload file'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => openEditDocument(document)}>
              Edit
            </Button>
          </div>
        ),
      })
    }
    return columns
  }, [canManageDocumentRecords])

  const leaveColumns = useMemo<DataGridColumn<LeaveRequestOut>[]>(
    () => [
      {
        id: 'type',
        header: 'Type',
        filter: 'select',
        filterValue: (request) => leaveTypeName(leaveTypes, request.leave_type_code),
        cell: (request) => leaveTypeName(leaveTypes, request.leave_type_code),
      },
      { id: 'dates', header: 'Dates', cell: (request) => formatLeaveDateRange(request) },
      { id: 'days', header: 'Days', align: 'right', mono: true, cell: (request) => formatWorkingDays(request.working_days) },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (request) => request.status,
        cell: (request) => <StatusChip status={request.status} />,
      },
    ],
    [leaveTypes],
  )

  const caseColumns = useMemo<DataGridColumn<CaseOut>[]>(
    () => [
      {
        id: 'kind',
        header: 'Kind',
        filter: 'select',
        filterValue: (hrCase) => caseKindLabel(hrCase.kind),
        cell: (hrCase) => caseKindLabel(hrCase.kind),
      },
      {
        id: 'subject',
        header: 'Subject',
        filter: 'text',
        filterValue: (hrCase) => hrCase.subject,
        cell: (hrCase) => <span className="font-semibold text-ink">{hrCase.subject}</span>,
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (hrCase) => caseStatusLabel(hrCase.status),
        cell: (hrCase) => <StatusChip status={hrCase.status === 'closed' ? 'closed' : 'open'} />,
      },
      { id: 'opened', header: 'Opened', cell: (hrCase) => formatEmployeeDate(hrCase.created_at.slice(0, 10)) },
    ],
    [],
  )

  // Every hook is above this guard. The early return MUST follow them so the hook count/order stays
  // stable across the loading→loaded transition; otherwise the first (cold-cache) render returns here
  // before the column `useMemo`s run and the next render calls more hooks — React throws "Rendered
  // more hooks than during the previous render" (which the route ErrorBoundary showed as "page not found").
  if (isLoading || !employee) {
    return (
      <div className="flex items-center justify-center p-12">
        <Spinner size="lg" label="Loading employee" />
      </div>
    )
  }

  // --- Derived display values ------------------------------------------------------------------

  const positionOptions = positions.map((position) => ({ value: position.id, label: position.title }))
  // Departments only — plus the employee's current node even if it was re-typed away from
  // department, so the field still renders and the assignment can be kept.
  const orgUnitOptions = orgUnitsFlat
    .filter(({ unit }) => unit.kind === 'department' || unit.id === employee.org_unit_id)
    .map(({ unit }) => ({ value: unit.id, label: unit.name }))
  const managerOptions = employees
    .filter((candidate) => candidate.id !== employee.id)
    .map((candidate) => ({ value: candidate.id, label: `${candidate.first_name} ${candidate.last_name}` }))

  const summaryItems = [
    { key: 'position', label: 'Designation', value: employee.position_id ? positionById.get(employee.position_id)?.title ?? '—' : '—' },
    { key: 'org_unit', label: 'Department', value: employee.org_unit_id ? orgUnitById.get(employee.org_unit_id)?.name ?? '—' : '—' },
    { key: 'manager', label: 'Manager', value: employee.manager?.label ?? '—' },
    { key: 'hire_date', label: 'Hire date', value: formatEmployeeDate(employee.hire_date) },
    { key: 'status', label: 'Status', value: <StatusChip status={employee.status} /> },
    terminated
      ? { key: 'termination_date', label: 'Termination date', value: formatEmployeeDate(employee.termination_date) }
      : { key: 'probation', label: 'Probation', value: probationLabel(employee.probation_end) },
  ]

  return (
    <PageLayout
      breadcrumb={[
        'HR',
        <Link key="employees" to="/hrms/employees" className="hover:text-ink hover:underline">
          Employees
        </Link>,
      ]}
      title={employeeFullName(employee)}
      subtitle={
        <div className="flex items-center gap-3">
          <span className="font-mono text-small text-muted">{employee.employee_no}</span>
          <StatusChip status={employee.status} />
        </div>
      }
      actions={
        canTerminate ? (
          <Button variant="danger" onClick={openTerminate}>
            Terminate
          </Button>
        ) : undefined
      }
    >
      <Tabs defaultValue="employment">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="employment">Employment</TabsTrigger>
          <TabsTrigger value="education">Education and experience</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="checklists">Checklists</TabsTrigger>
          {canReadAllLeave && <TabsTrigger value="leave">Leave</TabsTrigger>}
          {canReadCases && <TabsTrigger value="cases">Cases</TabsTrigger>}
        </TabsList>

        <TabsContent value="profile">
          <div className="flex flex-col gap-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                {photoUrl ? (
                  <img src={photoUrl} alt={employeeFullName(employee)} className="h-16 w-16 rounded-full object-cover" />
                ) : (
                  <Avatar name={employeeFullName(employee)} size="lg" />
                )}
                {canEditProfile && (
                  <Button size="sm" variant="secondary" onClick={changePhoto}>
                    {employee.photo_ref ? 'Change photo' : 'Add photo'}
                  </Button>
                )}
              </div>
            </div>
            <Card
              title="Identity"
              action={canEditProfile && <Button size="sm" variant="secondary" aria-label="Edit identity" onClick={() => openSection('identity')}>Edit</Button>}
            >
              <DetailList
                items={[
                  { key: 'first_name', label: 'First name', value: employee.first_name },
                  { key: 'middle_name', label: 'Middle name', value: employee.middle_name || '—' },
                  { key: 'last_name', label: 'Last name', value: employee.last_name },
                  { key: 'preferred_name', label: 'Preferred name', value: employee.preferred_name || '—' },
                  { key: 'date_of_birth', label: 'Date of birth', value: formatEmployeeDate(employee.date_of_birth) },
                  { key: 'gender', label: 'Gender', value: employee.gender || '—' },
                  { key: 'nationality', label: 'Nationality', value: employee.nationality || '—' },
                ]}
              />
            </Card>
            <Card
              title="Contact"
              action={canEditProfile && <Button size="sm" variant="secondary" aria-label="Edit contact" onClick={() => openSection('contact')}>Edit</Button>}
            >
              <DetailList
                items={[
                  { key: 'email', label: 'Work email', value: employee.email || '—' },
                  { key: 'personal_email', label: 'Personal email', value: employee.personal_email || '—' },
                  { key: 'phone', label: 'Phone', value: employee.phone || '—' },
                  { key: 'phone_alt', label: 'Alternate phone', value: employee.phone_alt || '—' },
                  {
                    key: 'address',
                    label: 'Address',
                    value: [employee.address_line1, employee.address_line2, employee.city, employee.region, employee.postal_code, employee.country_code]
                      .filter(Boolean)
                      .join(', ') || '—',
                  },
                ]}
              />
            </Card>
            <Card
              title="Emergency contact"
              action={canEditProfile && <Button size="sm" variant="secondary" aria-label="Edit emergency" onClick={() => openSection('emergency')}>Edit</Button>}
            >
              <DetailList
                items={[
                  { key: 'emergency_name', label: 'Name', value: employee.emergency_name || '—' },
                  { key: 'emergency_phone', label: 'Phone', value: employee.emergency_phone || '—' },
                  { key: 'emergency_relationship', label: 'Relationship', value: employee.emergency_relationship || '—' },
                ]}
              />
            </Card>
            <Card
              title="Account & access"
              action={canEditProfile && canReadUsers && <Button size="sm" variant="secondary" aria-label="Edit account" onClick={() => openSection('account')}>Edit</Button>}
            >
              <DetailList
                items={[
                  {
                    key: 'user',
                    label: 'Linked user account',
                    value: employee.user_id ? userEmailById.get(employee.user_id) ?? employee.user_id : 'Not linked',
                  },
                ]}
              />
            </Card>
            <Card
              title="Bank and other"
              action={canEditProfile && <Button size="sm" variant="secondary" aria-label="Edit bank" onClick={() => openSection('bank')}>Edit</Button>}
            >
              <DetailList
                items={[
                  { key: 'bank_ref', label: 'Bank reference', value: employee.bank_ref || '—' },
                ]}
              />
            </Card>
            {customFields.length > 0 && (
              <Card
                title="Custom fields"
                action={canEditProfile && <Button size="sm" variant="secondary" aria-label="Edit custom" onClick={() => openSection('custom')}>Edit</Button>}
              >
                <DetailList
                  items={customFields.map((field) => ({
                    key: field.key,
                    label: field.label,
                    value: customValueDisplay(field, employee.custom[field.key]),
                  }))}
                />
              </Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="employment">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="flex flex-col gap-6 lg:col-span-2">
              {canReadContracts && (
                <section className="flex flex-col gap-3">
                  <SectionHeading>Contracts</SectionHeading>
                  <DataGrid
                    columns={contractColumns}
                    rows={contracts}
                    rowKey={(contract) => contract.id}
                    emptyLabel="No contracts yet"
                    actions={canManageContractRecords ? <Button onClick={openAddContract}>New contract</Button> : undefined}
                    pageSize={12}
                  />
                </section>
              )}

              <section className="flex flex-col gap-3">
                <SectionHeading>History</SectionHeading>
                {history.length === 0 ? (
                  <EmptyState title="No history yet" />
                ) : (
                  <ul className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
                    {history.map((event) => {
                      const detail = historyDetailLine(event)
                      return (
                        <li
                          key={event.id}
                          className="flex items-start justify-between gap-4 border-b border-line pb-4 last:border-b-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">{historyKindLabel(event.kind)}</p>
                            {detail && <p className="text-small text-muted">{detail}</p>}
                          </div>
                          <div className="shrink-0 text-right text-small text-muted">
                            <p>{formatEmployeeDate(event.effective_date)}</p>
                            {event.actor_id && <p>by {userEmailById.get(event.actor_id) ?? '—'}</p>}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            </div>

            <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-6 lg:col-span-1">
              <div className="flex items-center justify-between">
                <h2 className="text-panel-title font-bold text-ink">Employment</h2>
                {canEditProfile && (
                  <Button size="sm" variant="secondary" aria-label="Edit job" onClick={() => openSection('job')}>
                    Edit
                  </Button>
                )}
              </div>
              <DetailList items={summaryItems} />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="education">
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-3">
              <SectionHeading>Education</SectionHeading>
              <DataGrid
                columns={educationColumns}
                rows={education}
                rowKey={(item) => item.id}
                emptyLabel="No education records yet"
                actions={canManageRecords ? <Button onClick={openAddEducation}>New education</Button> : undefined}
                pageSize={12}
              />
            </section>
            <section className="flex flex-col gap-3">
              <SectionHeading>Experience</SectionHeading>
              <DataGrid
                columns={experienceColumns}
                rows={experience}
                rowKey={(item) => item.id}
                emptyLabel="No experience records yet"
                actions={canManageRecords ? <Button onClick={openAddExperience}>New experience</Button> : undefined}
                pageSize={12}
              />
            </section>
          </div>
        </TabsContent>

        <TabsContent value="documents">
          {canReadDocuments && (
            <section className="flex flex-col gap-3">
              <SectionHeading>Documents</SectionHeading>
              <DataGrid
                columns={documentColumns}
                rows={documents}
                rowKey={(document) => document.id}
                emptyLabel="No documents yet"
                actions={canManageDocumentRecords ? <Button onClick={openAddDocument}>New document</Button> : undefined}
                pageSize={12}
              />
            </section>
          )}
        </TabsContent>

        <TabsContent value="checklists">
          <section className="flex flex-col gap-4">
            <SectionHeading>Onboarding / offboarding checklists</SectionHeading>
            {checklistRuns.length === 0 ? (
              <EmptyState title="No checklists" description="No onboarding or offboarding checklist has run for this employee." />
            ) : (
              checklistRuns.map((run) => (
                <Card key={run.id} title={`${triggerLabel(run.trigger)} checklist`}>
                  <div className="mb-3">
                    <Badge variant={run.status === 'done' ? 'success' : 'neutral'}>
                      {run.status === 'done' ? 'Completed' : 'In progress'}
                    </Badge>
                  </div>
                  <ol className="flex flex-col gap-2">
                    {[...run.items].sort((a, b) => a.order - b.order).map((item, index) => (
                      <li key={item.id} className="flex items-center gap-3 border-b border-line pb-2 last:border-b-0 last:pb-0">
                        <span className="w-6 shrink-0 text-right font-mono text-small text-muted">{index + 1}</span>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="text-body text-ink">{item.label}</span>
                          {item.assignee_role && <span className="text-small text-muted">{item.assignee_role}</span>}
                        </div>
                        <Badge variant={item.status === 'done' ? 'success' : 'neutral'}>
                          {item.status === 'done' ? 'Done' : 'Pending'}
                        </Badge>
                      </li>
                    ))}
                  </ol>
                </Card>
              ))
            )}
          </section>
        </TabsContent>

        {canReadAllLeave && (
          <TabsContent value="leave">
            <section className="flex flex-col gap-3">
              <SectionHeading>Leave requests</SectionHeading>
              <DataGrid
                columns={leaveColumns}
                rows={employeeLeave}
                rowKey={(request) => request.id}
                searchPlaceholder="Filter by type"
                emptyLabel="No leave requests"
                pageSize={12}
              />
            </section>
          </TabsContent>
        )}

        {canReadCases && (
          <TabsContent value="cases">
            <section className="flex flex-col gap-3">
              <SectionHeading>HR cases</SectionHeading>
              <DataGrid
                columns={caseColumns}
                rows={employeeCases}
                rowKey={(hrCase) => hrCase.id}
                searchPlaceholder="Filter by subject"
                emptyLabel="No cases"
                pageSize={12}
              />
            </section>
          </TabsContent>
        )}
      </Tabs>

      {/* Terminate */}
      <SidePanel
        open={terminateOpen}
        onOpenChange={setTerminateOpen}
        title={`Terminate ${employeeFullName(employee)}`}
        onConfirm={
          terminateDate && terminateConfirm === employeeFullName(employee) ? () => void handleTerminate() : undefined
        }
        footer={
          <DialogFooter
            primaryLabel="Terminate employee"
            primaryVariant="danger"
            primaryDisabled={!terminateDate || terminateConfirm !== employeeFullName(employee)}
            primaryLoading={terminateEmployee.isPending}
            onCancel={() => setTerminateOpen(false)}
            onPrimary={() => void handleTerminate()}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Alert variant="warn" title="This can't be undone">
            Terminating starts an offboarding checklist for {employeeFullName(employee)}.
          </Alert>
          <Field label="Effective date">
            <DateField value={terminateDate} onChange={setTerminateDate} aria-label="Effective date" />
          </Field>
          <Field label="Note">
            <TextArea value={terminateNote} onChange={(event) => setTerminateNote(event.target.value)} />
          </Field>
          <Field label={`Type ${employeeFullName(employee)} to confirm`}>
            <Input value={terminateConfirm} onChange={(event) => setTerminateConfirm(event.target.value)} />
          </Field>
        </div>
      </SidePanel>

      {/* Per-section edit (admin) */}
      <SidePanel
        open={editSection !== null}
        onOpenChange={(open) => !open && setEditSection(null)}
        title={editSection ? `Edit ${SECTION_TITLE[editSection].toLowerCase()}` : 'Edit'}
        onConfirm={() => void handleSaveSection()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setEditSection(null)}
            onPrimary={() => void handleSaveSection()}
            primaryLoading={updateEmployee.isPending}
            primaryDisabled={!canSaveSection}
          />
        }
      >
        <div className="flex flex-col gap-4">
          {editSection === 'identity' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name">
                  <Input value={editForm.first_name} onChange={(event) => setEditField('first_name', event.target.value)} />
                </Field>
                <Field label="Last name">
                  <Input value={editForm.last_name} onChange={(event) => setEditField('last_name', event.target.value)} />
                </Field>
                <Field label="Middle name">
                  <Input value={editForm.middle_name} onChange={(event) => setEditField('middle_name', event.target.value)} />
                </Field>
                <Field label="Preferred name">
                  <Input value={editForm.preferred_name} onChange={(event) => setEditField('preferred_name', event.target.value)} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date of birth">
                  <DateField value={editForm.date_of_birth} onChange={(value) => setEditField('date_of_birth', value)} aria-label="Date of birth" />
                </Field>
                <Field label="Gender">
                  <Select aria-label="Gender" options={withCurrent(GENDERS, editForm.gender)} value={editForm.gender} onValueChange={(value) => setEditField('gender', value)} placeholder="Select" />
                </Field>
              </div>
              <Field label="Nationality">
                <Input value={editForm.nationality} onChange={(event) => setEditField('nationality', event.target.value)} />
              </Field>
            </>
          )}

          {editSection === 'contact' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Work email">
                  <Input type="email" value={editForm.email} onChange={(event) => setEditField('email', event.target.value)} />
                </Field>
                <Field label="Personal email">
                  <Input type="email" value={editForm.personal_email} onChange={(event) => setEditField('personal_email', event.target.value)} />
                </Field>
                <Field label="Phone">
                  <Input value={editForm.phone} onChange={(event) => setEditField('phone', event.target.value)} />
                </Field>
                <Field label="Alternate phone">
                  <Input value={editForm.phone_alt} onChange={(event) => setEditField('phone_alt', event.target.value)} />
                </Field>
              </div>
              <Field label="Address line 1">
                <Input value={editForm.address_line1} onChange={(event) => setEditField('address_line1', event.target.value)} />
              </Field>
              <Field label="Address line 2">
                <Input value={editForm.address_line2} onChange={(event) => setEditField('address_line2', event.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Region">
                  <Select aria-label="Region" options={withCurrent(PK_REGIONS, editForm.region)} value={editForm.region} onValueChange={setEditRegion} placeholder="Select a region" />
                </Field>
                <Field label="City">
                  <Select aria-label="City" options={withCurrent(citiesForRegion(editForm.region), editForm.city)} value={editForm.city} onValueChange={(value) => setEditField('city', value)} placeholder="Select a city" disabled={!editForm.region} />
                </Field>
                <Field label="Postal code">
                  <Input value={editForm.postal_code} onChange={(event) => setEditField('postal_code', event.target.value)} />
                </Field>
                <Field label="Country">
                  <Select aria-label="Country" options={countryOptions(editForm.country_code)} value={editForm.country_code} onValueChange={(value) => setEditField('country_code', value)} placeholder="Select a country" />
                </Field>
              </div>
            </>
          )}

          {editSection === 'emergency' && (
            <>
              <Field label="Name">
                <Input value={editForm.emergency_name} onChange={(event) => setEditField('emergency_name', event.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Phone">
                  <Input value={editForm.emergency_phone} onChange={(event) => setEditField('emergency_phone', event.target.value)} />
                </Field>
                <Field label="Relationship">
                  <Input value={editForm.emergency_relationship} onChange={(event) => setEditField('emergency_relationship', event.target.value)} />
                </Field>
              </div>
            </>
          )}

          {editSection === 'job' && (
            <>
              <Field label="Designation">
                <Select aria-label="Designation" options={positionOptions} value={editForm.position_id} onValueChange={(value) => setEditField('position_id', value)} placeholder="Select a designation" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Department">
                  <Select aria-label="Department" options={orgUnitOptions} value={editForm.org_unit_id} onValueChange={(value) => setEditField('org_unit_id', value)} placeholder="Select a department" />
                </Field>
                <Field label="Manager">
                  <Select aria-label="Manager" options={managerOptions} value={editForm.manager_id} onValueChange={(value) => setEditField('manager_id', value)} placeholder="Select a manager" />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Hire date">
                  <DateField value={editForm.hire_date} onChange={(value) => setEditField('hire_date', value)} aria-label="Hire date" />
                </Field>
                <Field label="Probation ends">
                  <DateField value={editForm.probation_end} onChange={(value) => setEditField('probation_end', value)} aria-label="Probation ends" />
                </Field>
              </div>
            </>
          )}

          {editSection === 'account' && (
            <Field label="Linked user account" help="The login that reaches this person's My HR self-service (leave requests, profile).">
              <Select
                aria-label="Linked user account"
                options={users.map((user) => ({ value: user.id, label: user.email }))}
                value={editForm.user_id}
                onValueChange={(value) => setEditField('user_id', value)}
                placeholder="Not linked"
              />
            </Field>
          )}

          {editSection === 'bank' && (
            <Field label="Bank reference">
              <Input value={editForm.bank_ref} onChange={(event) => setEditField('bank_ref', event.target.value)} />
            </Field>
          )}

          {editSection === 'custom' && (
            <div className="flex flex-col gap-4">
              {customFields.map((field) => (
                <CustomFieldControl
                  key={field.id}
                  field={field}
                  value={editForm.custom[field.key]}
                  onChange={(value) => setEditCustomValue(field.key, value)}
                />
              ))}
            </div>
          )}
        </div>
      </SidePanel>

      {/* Add/Edit contract */}
      <SidePanel
        open={contractPanel !== null}
        onOpenChange={(open) => !open && setContractPanel(null)}
        title={contractPanel?.mode === 'edit' ? 'Edit contract' : 'New contract'}
        onConfirm={() => void handleSaveContract()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setContractPanel(null)}
            onPrimary={() => void handleSaveContract()}
            primaryLoading={addContract.isPending || updateContract.isPending}
            primaryDisabled={!canSubmitContract}
          />
        }
        bottomActions={
          contractPanel?.mode !== 'edit' ? undefined : contractRemoveConfirm ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-small text-muted">Remove this contract? Can't be undone.</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setContractRemoveConfirm(false)}>
                  Cancel
                </Button>
                <Button variant="danger" loading={removeContract.isPending} onClick={() => void handleRemoveContract()}>
                  Confirm remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="danger-outline" onClick={() => setContractRemoveConfirm(true)}>
                Remove contract
              </Button>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Kind">
            <Select aria-label="Kind" options={CONTRACT_KIND_OPTIONS} value={contractKind} onValueChange={(value) => setContractKind(value as ContractKind)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <DateField value={contractStart} onChange={setContractStart} aria-label="Start date" />
            </Field>
            <Field label="End date" help={contractKind === 'fixed_term' ? 'Required for a fixed-term contract' : undefined}>
              <DateField value={contractEnd} onChange={setContractEnd} aria-label="End date" />
            </Field>
          </div>
          <Field label="Hours per week">
            <Input type="number" step="0.1" value={contractHours} onChange={(event) => setContractHours(event.target.value)} />
          </Field>
        </div>
      </SidePanel>

      {/* Add/Edit education */}
      <SidePanel
        open={educationPanel !== null}
        onOpenChange={(open) => !open && setEducationPanel(null)}
        title={educationPanel?.mode === 'edit' ? 'Edit education' : 'New education'}
        onConfirm={() => void handleSaveEducation()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setEducationPanel(null)}
            onPrimary={() => void handleSaveEducation()}
            primaryLoading={addEducation.isPending || updateEducation.isPending}
            primaryDisabled={!canSubmitEducation}
          />
        }
        bottomActions={
          educationPanel?.mode !== 'edit' ? undefined : eduRemoveConfirm ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-small text-muted">Remove this record? Can't be undone.</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setEduRemoveConfirm(false)}>
                  Cancel
                </Button>
                <Button variant="danger" loading={removeEducation.isPending} onClick={() => void handleRemoveEducation()}>
                  Confirm remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="danger-outline" onClick={() => setEduRemoveConfirm(true)}>
                Remove
              </Button>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Institution">
            <Input value={eduInstitution} onChange={(event) => setEduInstitution(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Degree">
              <Input value={eduDegree} onChange={(event) => setEduDegree(event.target.value)} />
            </Field>
            <Field label="Field of study">
              <Input value={eduField} onChange={(event) => setEduField(event.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <DateField value={eduStart} onChange={setEduStart} aria-label="Education start date" />
            </Field>
            <Field label="End date">
              <DateField value={eduEnd} onChange={setEduEnd} aria-label="Education end date" />
            </Field>
          </div>
          <Field label="Grade">
            <Input value={eduGrade} onChange={(event) => setEduGrade(event.target.value)} />
          </Field>
          <Field label="Notes">
            <TextArea value={eduNotes} onChange={(event) => setEduNotes(event.target.value)} />
          </Field>
        </div>
      </SidePanel>

      {/* Add/Edit experience */}
      <SidePanel
        open={experiencePanel !== null}
        onOpenChange={(open) => !open && setExperiencePanel(null)}
        title={experiencePanel?.mode === 'edit' ? 'Edit experience' : 'New experience'}
        onConfirm={() => void handleSaveExperience()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setExperiencePanel(null)}
            onPrimary={() => void handleSaveExperience()}
            primaryLoading={addExperience.isPending || updateExperience.isPending}
            primaryDisabled={!canSubmitExperience}
          />
        }
        bottomActions={
          experiencePanel?.mode !== 'edit' ? undefined : expRemoveConfirm ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-small text-muted">Remove this record? Can't be undone.</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setExpRemoveConfirm(false)}>
                  Cancel
                </Button>
                <Button variant="danger" loading={removeExperience.isPending} onClick={() => void handleRemoveExperience()}>
                  Confirm remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="danger-outline" onClick={() => setExpRemoveConfirm(true)}>
                Remove
              </Button>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Company">
            <Input value={expEmployer} onChange={(event) => setExpEmployer(event.target.value)} />
          </Field>
          <Field label="Title">
            <Input value={expTitle} onChange={(event) => setExpTitle(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <DateField value={expStart} onChange={setExpStart} aria-label="Experience start date" />
            </Field>
            <Field label="End date">
              <DateField value={expEnd} onChange={setExpEnd} aria-label="Experience end date" />
            </Field>
          </div>
          <Field label="Location">
            <Input value={expLocation} onChange={(event) => setExpLocation(event.target.value)} />
          </Field>
          <Field label="Description">
            <TextArea value={expDescription} onChange={(event) => setExpDescription(event.target.value)} />
          </Field>
        </div>
      </SidePanel>

      {/* Add/Edit document */}
      <SidePanel
        open={documentPanel !== null}
        onOpenChange={(open) => !open && setDocumentPanel(null)}
        title={documentPanel?.mode === 'edit' ? 'Edit document' : 'New document'}
        onConfirm={() => void handleSaveDocument()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setDocumentPanel(null)}
            onPrimary={() => void handleSaveDocument()}
            primaryLoading={addDocument.isPending || updateDocument.isPending}
            primaryDisabled={!canSubmitDocument}
          />
        }
        bottomActions={
          documentPanel?.mode !== 'edit' ? undefined : docRemoveConfirm ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-small text-muted">Remove this document? Can't be undone.</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setDocRemoveConfirm(false)}>
                  Cancel
                </Button>
                <Button variant="danger" loading={removeDocument.isPending} onClick={() => void handleRemoveDocument()}>
                  Confirm remove
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end">
              <Button variant="danger-outline" onClick={() => setDocRemoveConfirm(true)}>
                Remove document
              </Button>
            </div>
          )
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Kind" help="e.g. Permit, Licence, Identity, Insurance, Certificate">
            <Input value={docKind} onChange={(event) => setDocKind(event.target.value)} />
          </Field>
          <Field label="Name">
            <Input value={docName} onChange={(event) => setDocName(event.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Issued date">
              <DateField value={docIssued} onChange={setDocIssued} aria-label="Issued date" />
            </Field>
            <Field label="Expiry date">
              <DateField value={docExpiry} onChange={setDocExpiry} aria-label="Expiry date" />
            </Field>
          </div>
          {documentPanel?.mode === 'add' && (
            <Field label="File" help="Optional — attach now, or upload later from the list.">
              <div className="flex items-center gap-3">
                <Button variant="secondary" onClick={() => pickFile(setDocFile)}>
                  {docFile ? 'Change file' : 'Choose file'}
                </Button>
                <span className="truncate text-small text-muted">{docFile ? docFile.name : 'No file chosen'}</span>
              </div>
            </Field>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

interface CustomFieldControlProps {
  field: CustomFieldOut
  value: unknown
  onChange: (value: unknown) => void
}

/** Renders one custom field's control per its `kind` — mirrors `Employees.tsx`'s control (each
 *  route file owns its own copy rather than sharing one across list/detail screens). */
function CustomFieldControl({ field, value, onChange }: CustomFieldControlProps) {
  if (field.kind === 'boolean') {
    return <Checkbox label={field.label} checked={Boolean(value)} onCheckedChange={(checked) => onChange(checked === true)} />
  }

  if (field.kind === 'date') {
    return (
      <Field label={field.label}>
        <DateField value={(value as Date | null) ?? null} onChange={onChange} aria-label={field.label} />
      </Field>
    )
  }

  if (field.kind === 'enum') {
    const options = (field.options as unknown[]).map((option) => ({ value: String(option), label: String(option) }))
    return (
      <Field label={field.label}>
        <Select aria-label={field.label} options={options} value={(value as string) ?? ''} onValueChange={onChange} placeholder={`Select ${field.label.toLowerCase()}`} />
      </Field>
    )
  }

  if (field.kind === 'number') {
    return (
      <Field label={field.label}>
        <Input type="number" aria-label={field.label} value={(value as string) ?? ''} onChange={(event) => onChange(event.target.value)} />
      </Field>
    )
  }

  return (
    <Field label={field.label}>
      <Input aria-label={field.label} value={(value as string) ?? ''} onChange={(event) => onChange(event.target.value)} />
    </Field>
  )
}
