// Intent-named wrappers over the generated payroll hooks (named *Admin.ts to avoid a
// case-insensitive filesystem collision with the screen components in this folder).
import {
  useEasybizModulesPayrollApiCloseLoan,
  useEasybizModulesPayrollApiComputeRun,
  useEasybizModulesPayrollApiCreateComponent,
  useEasybizModulesPayrollApiCreateLoan,
  useEasybizModulesPayrollApiListLoans,
  useEasybizModulesPayrollApiCreatePayGroup,
  useEasybizModulesPayrollApiCreateRun,
  useEasybizModulesPayrollApiCreateSalary,
  useEasybizModulesPayrollApiCreateStructure,
  useEasybizModulesPayrollApiGetPayslip,
  useEasybizModulesPayrollApiGetRun,
  useEasybizModulesPayrollApiApproveClawback,
  useEasybizModulesPayrollApiCancelClawback,
  useEasybizModulesPayrollApiListCarryForward,
  useEasybizModulesPayrollApiListClawbacks,
  useEasybizModulesPayrollApiListComponents,
  useEasybizModulesPayrollApiListPayGroups,
  useEasybizModulesPayrollApiListPayslips,
  useEasybizModulesPayrollApiListRuns,
  useEasybizModulesPayrollApiListSalaries,
  useEasybizModulesPayrollApiListStructures,
  useEasybizModulesPayrollApiMarkPaid,
  useEasybizModulesPayrollApiMyPayslips,
  useEasybizModulesPayrollApiRunPayslips,
  useEasybizModulesPayrollApiSetPaymentMethod,
  useEasybizModulesPayrollApiSubmitRun,
  useEasybizModulesPayrollApiUpdateComponent,
  useEasybizModulesPayrollApiUpdatePayGroup,
  useEasybizModulesPayrollApiUpdateSalary,
  useEasybizModulesPayrollApiUpdateStructure,
  useEasybizModulesPayrollApiValidateComponent,
  useEasybizModulesPayrollApiListTaxRuleSets,
  useEasybizModulesPayrollApiCreateTaxRuleSet,
  useEasybizModulesPayrollApiUpdateTaxRuleSet,
  useEasybizModulesPayrollApiActivateTaxRuleSet,
  useEasybizModulesPayrollApiListStatutorySchemes,
  useEasybizModulesPayrollApiCreateStatutoryScheme,
  useEasybizModulesPayrollApiUpdateStatutoryScheme,
  useEasybizModulesPayrollApiDeleteStatutoryScheme,
} from '@easybiz/api-client'

// Components
export const usePayComponents = useEasybizModulesPayrollApiListComponents
export const useCreateComponent = useEasybizModulesPayrollApiCreateComponent
export const useUpdateComponent = useEasybizModulesPayrollApiUpdateComponent
export const useValidateComponent = useEasybizModulesPayrollApiValidateComponent

// Structures
export const useStructures = useEasybizModulesPayrollApiListStructures
export const useCreateStructure = useEasybizModulesPayrollApiCreateStructure
export const useUpdateStructure = useEasybizModulesPayrollApiUpdateStructure

// Pay groups
export const usePayGroups = useEasybizModulesPayrollApiListPayGroups
export const useCreatePayGroup = useEasybizModulesPayrollApiCreatePayGroup
export const useUpdatePayGroup = useEasybizModulesPayrollApiUpdatePayGroup

// Salaries
export const useSalaries = useEasybizModulesPayrollApiListSalaries
export const useCreateSalary = useEasybizModulesPayrollApiCreateSalary
export const useUpdateSalary = useEasybizModulesPayrollApiUpdateSalary

// Runs
export const useRuns = useEasybizModulesPayrollApiListRuns
export const useRun = useEasybizModulesPayrollApiGetRun
export const useRunPayslips = useEasybizModulesPayrollApiRunPayslips
export const useSetPaymentMethod = useEasybizModulesPayrollApiSetPaymentMethod
export const useCreateRun = useEasybizModulesPayrollApiCreateRun
export const useComputeRun = useEasybizModulesPayrollApiComputeRun
export const useSubmitRun = useEasybizModulesPayrollApiSubmitRun
export const useMarkPaid = useEasybizModulesPayrollApiMarkPaid

// Loans
export const useLoans = useEasybizModulesPayrollApiListLoans
export const useCreateLoan = useEasybizModulesPayrollApiCreateLoan
export const useCloseLoan = useEasybizModulesPayrollApiCloseLoan

// Carry-forward (read-only deferred-deduction ledger)
export const useCarryForward = useEasybizModulesPayrollApiListCarryForward

// Clawbacks (overpayment recovery)
export const useClawbacks = useEasybizModulesPayrollApiListClawbacks
export const useApproveClawback = useEasybizModulesPayrollApiApproveClawback
export const useCancelClawback = useEasybizModulesPayrollApiCancelClawback

// Tax + statutory
export const useTaxRuleSets = useEasybizModulesPayrollApiListTaxRuleSets
export const useCreateTaxRuleSet = useEasybizModulesPayrollApiCreateTaxRuleSet
export const useUpdateTaxRuleSet = useEasybizModulesPayrollApiUpdateTaxRuleSet
export const useActivateTaxRuleSet = useEasybizModulesPayrollApiActivateTaxRuleSet
export const useStatutorySchemes = useEasybizModulesPayrollApiListStatutorySchemes
export const useCreateStatutoryScheme = useEasybizModulesPayrollApiCreateStatutoryScheme
export const useUpdateStatutoryScheme = useEasybizModulesPayrollApiUpdateStatutoryScheme
export const useDeleteStatutoryScheme = useEasybizModulesPayrollApiDeleteStatutoryScheme

// Payslips
export const usePayslips = useEasybizModulesPayrollApiListPayslips
export const useMyPayslips = useEasybizModulesPayrollApiMyPayslips
export const usePayslip = useEasybizModulesPayrollApiGetPayslip
