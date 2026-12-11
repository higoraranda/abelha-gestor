export interface User {
  id: string
  name: string | null
  email: string
  organizationId: string
}

export interface Client {
  favorite?: boolean
  totalCount?: number
  id: string
  organizationId: string
  name: string | null
  email: string | null
  whatsapp: string | null
  notes: string | null
  createdAt: string
  activeService?: string | null
  monthlyFee?: number | null
  contractEndDate?: string | null
  financialStatus?: ReceivableStatus | null
}

export type PaymentMethod = 'cash' | 'two_installments' | 'three_installments'
export type ContractStatus = 'active' | 'completed' | 'cancelled'
export type ReceivableStatus = 'open' | 'paid' | 'overdue' | 'cancelled'
export type IncomeOrigin = 'contract' | 'standalone' | 'recurring'
export type IncomeCategory = 'services' | 'subscriptions' | 'products' | 'other'

export interface Receivable {
  id: string
  organizationId: string
  clientId: string | null
  contractId: string | null
  kind: 'setup_installment' | 'monthly_fee' | 'standalone' | 'recurring'
  origin: IncomeOrigin
  category: IncomeCategory | null
  recurrenceId: string | null
  notes: string | null
  installmentNumber: number | null
  description: string
  amount: number
  dueDate: string
  status: ReceivableStatus
  paidAt: string | null
  createdAt: string
  updatedAt: string
  clientName?: string | null
  serviceName?: string
}

export interface FinanceRecurrence {
  id: string
  clientId: string | null
  clientName?: string | null
  description: string
  amount: number
  category: IncomeCategory
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual'
  firstDueDate: string
  endDate: string | null
  notes: string | null
  status: 'active' | 'paused' | 'cancelled'
}

export interface ClientContract {
  id: string
  organizationId: string
  clientId: string
  catalogItemId: string | null
  serviceName: string
  serviceDescription: string | null
  serviceSnapshot: Record<string, unknown>
  grossAmount: number
  discountPercent: number
  finalAmount: number
  paymentMethod: PaymentMethod
  monthlyFee: number
  monthlyDueDay: number | null
  developmentStartDate: string
  developmentEndDate: string
  contractEndDate: string
  status: ContractStatus
  notes: string | null
  createdAt: string
  updatedAt: string
  receivables: Receivable[]
}

export interface NewContractInput {
  catalogItemId: string | null
  serviceName: string
  serviceDescription: string | null
  grossAmount: number
  paymentMethod: PaymentMethod
  monthlyFee: number
  monthlyDueDay: number | null
  developmentStartDate: string
  developmentEndDate: string
  contractEndDate: string
  notes?: string | null
}

export interface ClientDetail extends Client {
  contracts: ClientContract[]
}

export interface FinanceSummary {
  receivedMonth: number
  openAmount: number
  overdueAmount: number
  projectedTotal: number
  activeMrr: number
  expensesMonth: number
  balanceMonth: number
  monthly: Array<{ month: string; received: number; projected: number; expenses?: number }>
  expenseCategories?: Array<{ category: ExpenseCategory; amount: number }>
}

export interface FinanceClientSummary {
  clientId: string
  clientName: string | null
  email: string | null
  whatsapp: string | null
  serviceNames: string
  totalAmount: number
  paidAmount: number
  remainingAmount: number
  overdueAmount: number
  activeMrr: number
  nextDueDate: string | null
}

export interface FinanceClientDetail extends FinanceClientSummary {
  receivables: Receivable[]
}

export type ExpenseCategory = 'subscriptions' | 'ads' | 'tools' | 'taxes' | 'services' | 'infrastructure' | 'other'
export type ExpenseStatus = 'planned' | 'paid'

export interface Expense {
  id: string
  organizationId: string
  description: string
  category: ExpenseCategory
  amount: number
  expenseDate: string
  status: ExpenseStatus
  paidAt: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface Reminder {
  id: string
  organizationId: string
  title: string
  description: string | null
  dueAt: string
  completed: boolean
  linkedType: 'client' | 'growth' | null
  linkedId: string | null
  createdAt: string
}

export type CatalogItemType = 'service' | 'package' | 'plan' | 'addon' | 'option'

export interface CatalogItem {
  id: string
  organizationId: string
  code: string | null
  name: string
  description: string | null
  itemType: CatalogItemType
  category: string
  basePrice: number
  setupPrice: number | null
  monthlyPrice: number | null
  premiumMonthlyPrice: number | null
  weight: number | null
  pagesIncluded: number | null
  extraPagePrice: number | null
  multiplier: number | null
  perPage: boolean
  featured: boolean
  active: boolean
  includedItemCodes: string[]
  attributes: Record<string, unknown>
  createdAt: string
  updatedAt: string
}
