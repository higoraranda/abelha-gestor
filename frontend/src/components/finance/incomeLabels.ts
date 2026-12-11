import type { FinanceRecurrence, IncomeCategory, IncomeOrigin } from '@/types'

export const incomeCategories: Record<IncomeCategory, string> = {
  services: 'Serviços',
  subscriptions: 'Assinaturas',
  products: 'Produtos',
  other: 'Outras receitas',
}

export const incomeOrigins: Record<IncomeOrigin, string> = {
  contract: 'Contrato',
  standalone: 'Entrada avulsa',
  recurring: 'Recorrência',
}

export const frequencies: Record<FinanceRecurrence['frequency'], string> = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
}

export type IncomeClient = { id: string; name: string | null }
