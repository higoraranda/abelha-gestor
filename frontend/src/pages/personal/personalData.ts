export interface Cycle { id: string; name: string; starts_on: string; closes_on: string }
export interface Plan { month: string; income: number; budget: number; savings_goal: number; saved: number }
export interface Entry { recorded_on: string; amount: number; variation: number | null }
export interface Finance {
  cycles: Cycle[]
  selected_cycle: string | null
  plans: Plan[]
  monthly: { month: string; total: number; cycles: number }[]
  summary: { current: number | null; variation: number | null; average: number | null; projected: number | null; history: Entry[] }
}

export interface Subscription {
  id: string
  name: string
  category: string
  amount: number
  frequency: 'monthly' | 'yearly'
  due_on: string
  scope: 'personal' | 'professional'
  active: boolean
  notes: string
  payment_method: string
}

export interface Subscriptions {
  subscriptions: Subscription[]
  payments: { id: string; subscription_id: string; amount: number; paid_on: string; due_on: string }[]
  changes: { id: string; subscription_id: string; previous_amount: number; new_amount: number; created_at: string }[]
  monthly: number
  annual: number
}
