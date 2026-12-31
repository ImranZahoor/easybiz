import { Navigate, type RouteObject } from 'react-router-dom'
import { AppLayout } from './AppLayout'
import { ErrorBoundary } from './ErrorBoundary'
import { NotFound } from './errorPages/NotFound'
import { RequireAuth } from '../auth/RequireAuth'
import { Modules } from '../routes/admin/Modules'
import { AcceptInvite } from '../routes/AcceptInvite'
import { Account } from '../routes/account/Account'
import { DesignSystem } from '../routes/DesignSystem'
import { Home } from '../routes/Home'
import { Login } from '../routes/Login'
import { ApiKeys } from '../routes/apikeys/ApiKeys'
import { AuditLog } from '../routes/audit/AuditLog'
import { Accrual } from '../routes/hrms/Accrual'
import { Calendars } from '../routes/hrms/Calendars'
import { Cases } from '../routes/hrms/Cases'
import { ChecklistTemplates } from '../routes/hrms/ChecklistTemplates'
import { Policies as HrPolicies } from '../routes/hrms/Policies'
import { Compliance } from '../routes/hrms/Compliance'
import { CustomFields } from '../routes/hrms/CustomFields'
import { EmployeeDetail } from '../routes/hrms/EmployeeDetail'
import { Employees } from '../routes/hrms/Employees'
import { LeaveInbox } from '../routes/hrms/LeaveInbox'
import { LeaveTypes } from '../routes/hrms/LeaveTypes'
import { Grades } from '../routes/hrms/Grades'
import { Cadres } from '../routes/hrms/Cadres'
import { DocumentKinds } from '../routes/hrms/DocumentKinds'
import { MyTeam } from '../routes/hrms/MyTeam'
import { Positions } from '../routes/hrms/Positions'
import { Reports } from '../routes/hrms/Reports'
import { MyHrLayout } from '../routes/myhr/MyHrLayout'
import { OrgTree } from '../routes/org/OrgTree'
import { Policies } from '../routes/policies/Policies'
import { Roles } from '../routes/roles/Roles'
import { Workflows } from '../routes/workflows/Workflows'
import { WorkflowEditor } from '../routes/workflows/WorkflowEditor'
import { NotificationsAdmin } from '../routes/notifications/NotificationsAdmin'
import { DocumentTemplates } from '../routes/reporting/DocumentTemplates'
import { Reports as ReportingReports } from '../routes/reporting/Reports'
import { Components as PayrollComponents } from '../routes/payroll/Components'
import { Operations as ProductionOperations } from '../routes/production/Operations'
import { ProductionEntries } from '../routes/production/ProductionEntries'
import { WorkedHours as ProductionWorkedHours } from '../routes/production/WorkedHours'
import { Rejections as ProductionRejections } from '../routes/production/Rejections'
import { TeamProduction as ProductionTeamProduction } from '../routes/production/TeamProduction'
import { TeamRejections as ProductionTeamRejections } from '../routes/production/TeamRejections'
import { Rates as PieceworkRates } from '../routes/piecework/Rates'
import { LineSplits as PieceworkLineSplits } from '../routes/piecework/LineSplits'
import { Structures as PayrollStructures } from '../routes/payroll/Structures'
import { StructureEditor } from '../routes/payroll/StructureEditor'
import { PayGroups } from '../routes/payroll/PayGroups'
import { Salaries } from '../routes/payroll/Salaries'
import { PayRuns } from '../routes/payroll/PayRuns'
import { PayRunDetail } from '../routes/payroll/PayRunDetail'
import { Payslips } from '../routes/payroll/Payslips'
import { Payslip } from '../routes/payroll/Payslip'
import { MyPayslips } from '../routes/payroll/MyPayslips'
import { Approvals as PayrollApprovals } from '../routes/payroll/Approvals'
import { Loans as PayrollLoans } from '../routes/payroll/Loans'
import { CarryForward as PayrollCarryForward } from '../routes/payroll/CarryForward'
import { Clawbacks as PayrollClawbacks } from '../routes/payroll/Clawbacks'
import { TaxSlabs as PayrollTaxSlabs } from '../routes/payroll/TaxSlabs'
import { StatutorySchemes as PayrollStatutorySchemes } from '../routes/payroll/StatutorySchemes'
import { Devices as AttendanceDevices } from '../routes/attendance/Devices'
import { Badges as AttendanceBadges } from '../routes/attendance/Badges'
import { Shifts as AttendanceShifts } from '../routes/attendance/Shifts'
import { Roster as AttendanceRoster } from '../routes/attendance/Roster'
import { Days as AttendanceDays } from '../routes/attendance/Days'
import { Punches as AttendancePunches } from '../routes/attendance/Punches'
import { Regularizations as AttendanceRegularizations } from '../routes/attendance/Regularizations'
import { Overtime as AttendanceOvertime } from '../routes/attendance/Overtime'
import { OvertimeEligibility as AttendanceOvertimeEligibility } from '../routes/attendance/OvertimeEligibility'
import { Parties } from '../routes/parties/Parties'
import { Items } from '../routes/items/Items'
import { ChartOfAccounts } from '../routes/accounting/ChartOfAccounts'
import { Journals as AccountingJournals } from '../routes/accounting/Journals'
import { Periods as AccountingPeriods } from '../routes/accounting/Periods'
import { TrialBalance as AccountingTrialBalance } from '../routes/accounting/TrialBalance'
import { Settings } from '../routes/settings/Settings'
import { MyTime } from '../routes/timesheets/MyTime'
import { Projects } from '../routes/timesheets/Projects'
import { ReviewQueue } from '../routes/timesheets/ReviewQueue'
import { Users } from '../routes/users/Users'

// Child routes under the authed AppLayout shell. Exported for route-level tests.
// errorElement lives on each child (not the parent `/`) so a thrown ApiError
// renders the matching error page inside AppLayout's content area — the sidebar
// + topbar stay. The 401 case inside ErrorBoundary still redirects to /login.
export const appChildRoutes: RouteObject[] = [
  { index: true, element: <Home />, errorElement: <ErrorBoundary /> },
  // `/timesheets` is the server menu's canonical timesheets route (the module home =
  // My time); `/timesheets/my-time` renders the same screen so older links still resolve.
  { path: 'timesheets', element: <MyTime />, errorElement: <ErrorBoundary /> },
  { path: 'timesheets/my-time', element: <MyTime />, errorElement: <ErrorBoundary /> },
  { path: 'timesheets/review', element: <ReviewQueue />, errorElement: <ErrorBoundary /> },
  { path: 'timesheets/projects', element: <Projects />, errorElement: <ErrorBoundary /> },
  // HR admin screens (module "hr") — placeholders only; each is replaced by its own screen in
  // a later PR. Titled per the sidebar item (see `menuToNav.ts`) so none of them 404.
  { path: 'hrms/employees', element: <Employees />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/employees/:id', element: <EmployeeDetail />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/positions', element: <Positions />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/leave', element: <LeaveInbox />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/my-team', element: <MyTeam />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/compliance', element: <Compliance />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/cases', element: <Cases />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/policies', element: <HrPolicies />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/reports', element: <Reports />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/leave-types', element: <LeaveTypes />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/grades', element: <Grades />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/cadres', element: <Cadres />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/document-kinds', element: <DocumentKinds />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/calendars', element: <Calendars />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/accrual', element: <Accrual />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/custom-fields', element: <CustomFields />, errorElement: <ErrorBoundary /> },
  { path: 'hrms/checklist-templates', element: <ChecklistTemplates />, errorElement: <ErrorBoundary /> },
  // "My HR" self-service area — available to every authenticated member (no permission gate),
  // reached via the TopBar's "My HR" button. `/my-hr` redirects to its default tab.
  { path: 'my-hr', element: <Navigate to="/my-hr/profile" replace />, errorElement: <ErrorBoundary /> },
  { path: 'my-hr/profile', element: <MyHrLayout />, errorElement: <ErrorBoundary /> },
  { path: 'my-hr/leave', element: <MyHrLayout />, errorElement: <ErrorBoundary /> },
  { path: 'my-hr/checklist', element: <MyHrLayout />, errorElement: <ErrorBoundary /> },
  { path: 'my-hr/shift', element: <MyHrLayout />, errorElement: <ErrorBoundary /> },
  { path: 'users', element: <Users />, errorElement: <ErrorBoundary /> },
  { path: 'roles', element: <Roles />, errorElement: <ErrorBoundary /> },
  { path: 'org-tree', element: <OrgTree />, errorElement: <ErrorBoundary /> },
  { path: 'policies', element: <Policies />, errorElement: <ErrorBoundary /> },
  { path: 'workflows', element: <Workflows />, errorElement: <ErrorBoundary /> },
  { path: 'workflows/new', element: <WorkflowEditor />, errorElement: <ErrorBoundary /> },
  { path: 'workflows/:id', element: <WorkflowEditor />, errorElement: <ErrorBoundary /> },
  { path: 'apikeys', element: <ApiKeys />, errorElement: <ErrorBoundary /> },
  { path: 'settings', element: <Settings />, errorElement: <ErrorBoundary /> },
  { path: 'notifications', element: <NotificationsAdmin />, errorElement: <ErrorBoundary /> },
  { path: 'document-templates', element: <DocumentTemplates />, errorElement: <ErrorBoundary /> },
  { path: 'reports', element: <ReportingReports />, errorElement: <ErrorBoundary /> },
  { path: 'audit-log', element: <AuditLog />, errorElement: <ErrorBoundary /> },
  { path: 'modules', element: <Modules />, errorElement: <ErrorBoundary /> },
  { path: 'account', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/access', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/preferences', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/sessions', element: <Account />, errorElement: <ErrorBoundary /> },
  { path: 'account/notifications', element: <Account />, errorElement: <ErrorBoundary /> },
  // Sessions moved under Account (Task 6) — the old standalone page just redirects.
  { path: 'sessions', element: <Navigate to="/account/sessions" replace />, errorElement: <ErrorBoundary /> },
  // Any unmatched path (e.g. a menu route with no built screen yet) renders NotFound
  // inside the shell rather than white-screening via the router's default error element.
  { path: 'payroll/pay-runs', element: <PayRuns />, errorElement: <ErrorBoundary /> },
  { path: 'production/operations', element: <ProductionOperations />, errorElement: <ErrorBoundary /> },
  { path: 'production/entries', element: <ProductionEntries />, errorElement: <ErrorBoundary /> },
  { path: 'production/worked-hours', element: <ProductionWorkedHours />, errorElement: <ErrorBoundary /> },
  { path: 'production/rejections', element: <ProductionRejections />, errorElement: <ErrorBoundary /> },
  { path: 'production/team-production', element: <ProductionTeamProduction />, errorElement: <ErrorBoundary /> },
  { path: 'production/team-rejections', element: <ProductionTeamRejections />, errorElement: <ErrorBoundary /> },
  { path: 'piecework/rates', element: <PieceworkRates />, errorElement: <ErrorBoundary /> },
  { path: 'piecework/line-splits', element: <PieceworkLineSplits />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/pay-runs/:id', element: <PayRunDetail />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/approvals', element: <PayrollApprovals />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/payslips', element: <Payslips />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/payslips/:id', element: <Payslip />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/my-payslips', element: <MyPayslips />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/components', element: <PayrollComponents />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/structures', element: <PayrollStructures />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/structures/new', element: <StructureEditor />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/structures/:id', element: <StructureEditor />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/pay-groups', element: <PayGroups />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/salaries', element: <Salaries />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/loans', element: <PayrollLoans />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/carry-forward', element: <PayrollCarryForward />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/clawbacks', element: <PayrollClawbacks />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/tax', element: <PayrollTaxSlabs />, errorElement: <ErrorBoundary /> },
  { path: 'payroll/statutory', element: <PayrollStatutorySchemes />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/days', element: <AttendanceDays />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/devices', element: <AttendanceDevices />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/badges', element: <AttendanceBadges />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/punches', element: <AttendancePunches />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/shifts', element: <AttendanceShifts />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/roster', element: <AttendanceRoster />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/regularizations', element: <AttendanceRegularizations />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/overtime', element: <AttendanceOvertime />, errorElement: <ErrorBoundary /> },
  { path: 'attendance/overtime-eligibility', element: <AttendanceOvertimeEligibility />, errorElement: <ErrorBoundary /> },
  { path: 'parties', element: <Parties />, errorElement: <ErrorBoundary /> },
  { path: 'items', element: <Items />, errorElement: <ErrorBoundary /> },
  { path: 'accounting/chart', element: <ChartOfAccounts />, errorElement: <ErrorBoundary /> },
  { path: 'accounting/journals', element: <AccountingJournals />, errorElement: <ErrorBoundary /> },
  { path: 'accounting/periods', element: <AccountingPeriods />, errorElement: <ErrorBoundary /> },
  { path: 'accounting/trial-balance', element: <AccountingTrialBalance />, errorElement: <ErrorBoundary /> },
  { path: '*', element: <NotFound />, errorElement: <ErrorBoundary /> },
]

export const appRoutes: RouteObject[] = [
  { path: '/login', element: <Login /> },
  { path: '/accept-invite', element: <AcceptInvite /> },
  { path: '/design-system', element: <DesignSystem /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: appChildRoutes,
  },
]
