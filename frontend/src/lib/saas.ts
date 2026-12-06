export const saasAccessPath = '/api/v1/saas/access'

export const commercialFeatures = {
  calculator: 'commercial.calculator',
  proposals: 'commercial.proposals',
  contracts: 'commercial.contracts',
  conversion: 'commercial.project_conversion',
  prompts: 'commercial.prompt_generation',
} as const

export type CommercialPermissions = Record<keyof typeof commercialFeatures, boolean>

export type SaasAccess = {
  platformAdmin: boolean
  betaTester?: boolean
  plan: { code: string; name: string; source: string; billingExempt: boolean }
  features: Record<string, { allowed: boolean; available: boolean; source: string; limit: number | null }>
  commercialHistory: boolean
}

export function commercialPermissions(access?: SaasAccess | null): CommercialPermissions {
  const allowed = (feature: keyof typeof commercialFeatures) => access?.features?.[commercialFeatures[feature]]?.allowed === true
  return {
    calculator: allowed('calculator'), proposals: allowed('proposals'), contracts: allowed('contracts'),
    conversion: allowed('conversion'), prompts: allowed('prompts'),
  }
}
