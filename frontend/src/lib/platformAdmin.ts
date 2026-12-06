import { APP_TIME_ZONE } from './time'

export const adminPath = '/api/v1/platform-admin'

export type AdminPlan = { code: string; name: string; description: string; features: { key: string; limit: number | null }[] }
export type AdminFeature = { key: string; label: string; description: string; premium: boolean; metered: boolean; implemented: boolean; enabled: boolean; mode: 'global' | 'selective' }
export type AdminOrganization = {
  id: string; name: string; createdAt: string; active: boolean; planCode: string; planSource: string;
  userCount: number; lastActivityAt: string | null; platformOwnerOrganization: boolean; betaTester?: boolean;
}
export type AdminUser = {
  id: string; name: string | null; email: string; role: string; betaTester?: boolean; active: boolean; platformActive: boolean;
  organizationActive: boolean; createdAt: string; lastActivityAt: string | null; organizationId: string;
  organizationName: string; planCode: string; platformOwner: boolean;
}
export type AdminUsage = { key: string; periodStart: string; used: number; limit: number | null; remaining: number | null }
export type AdminAudit = {
  id: string; actorUserId: string; organizationId: string | null; action: string; target: string;
  before: Record<string, unknown> | null; after: Record<string, unknown> | null;
  reason: string; correlationId: string; createdAt: string;
}
export type AdminEntitlement = {
  key: string; allowed: boolean; managed?: boolean; source: string; limit: number | null; decision: 'allow' | 'deny' | null;
  expiresAt: string | null; flagEnabled: boolean | null; overrideLimit: number | null;
}
export type AdminOrganizationDetail = { organization: AdminOrganization; entitlements: AdminEntitlement[]; usage: AdminUsage[]; audit: AdminAudit[] }
export type AdminPageResult<Item> = { items: Item[]; total: number; page: number; pageSize: number }
export type AdminOverview = {
  users: { total: number; active: number; activityWindowDays: number };
  organizations: { total: number; active: number; premium: number };
  plans: { code: string; name: string; count: number }[];
  grants: { active: number };
  features: { enabled: number; total: number };
  usage: { periodStart: string; operations: number };
  integrations: { key: string; label: string; state: 'configured' | 'unavailable'; configuredOrganizations?: number }[];
}

export const adminPageSize = 15
export const quantityMax = 1_000_000_000
export const count = new Intl.NumberFormat('pt-BR')
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: APP_TIME_ZONE })
const period = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const dateLabel = (value: string | null) => value ? dateTime.format(new Date(value)) : 'Sem registro'
export const periodLabel = (value: string) => period.format(new Date(value))

export function quantityField(fields: FormData, name: string) {
  const value = fields.get(name)
  return value === null || value === '' ? null : Number(value)
}

export function adminQuery(path: string, settings: Record<string, string | number> = {}) {
  const params = new URLSearchParams()
  Object.entries(settings).forEach(([key, value]) => { if (value !== '') params.set(key, String(value)) })
  return `${adminPath}/${path}${params.size ? '?' + params.toString() : ''}`
}

export function sourceLabel(source: string) {
  const labels: Record<string, string> = {
    platform_owner: 'Proprietário da plataforma', manual: 'Atribuição manual', default: 'Plano padrão',
    legacy: 'Acesso comercial migrado', plan: 'Plano da organização', granted: 'Liberação manual',
    revoked: 'Bloqueio manual', operational: 'Disponibilidade operacional', suspended: 'Conta suspensa',
    beta: 'Matriz da Beta Privada', unavailable: 'Indisponível', role: 'Papel da conta', none: 'Sem liberação', account: 'Estado da conta',
    subscription: 'Assinatura',
  }
  return labels[source] ?? source
}
