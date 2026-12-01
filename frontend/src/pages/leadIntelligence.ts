export const leadsPath = '/api/v1/prospecting/intelligence'
export const evidenceKinds: Record<string, string> = {
  identity: 'Identidade da empresa', request: 'Solicitação pública', pain: 'Problema publicado',
  workaround: 'Processo manual observado', change: 'Mudança comercial', contact: 'Canal comercial público',
}
export const priorities: Record<string, string> = {
  high: 'Alta prioridade', promising: 'Promissora', investigate: 'A investigar',
  excluded: 'Fora da lista principal', potential: 'Compatibilidade potencial',
}
export const qualifications: Record<string, string> = {
  demand: 'Demanda explícita', observable: 'Necessidade observável', potential: 'Compatibilidade potencial',
}
export const dimensions: Record<string, string> = {
  problem: 'Intensidade do problema', fit: 'Compatibilidade com o serviço', timing: 'Momento comercial',
  contact: 'Canal público', evidence: 'Qualidade das evidências',
}
export const statuses: Record<string, string> = {
  complete: 'Concluída', partial: 'Parcial', failed: 'Interrompida', cancelled: 'Cancelada', running: 'Em consulta',
}
export const levels = { quick: 5, standard: 10, deep: 20 }
export type Criteria = {
  mode: 'local' | 'smart'; niche: string; city: string; state: string; region: string
  service: string; product: string; profile: string; needs: string; preferences: string
  level: keyof typeof levels; limit: number; newOnly: boolean; onlyContact: boolean
}
export const initialCriteria: Criteria = {
  mode: 'local', niche: '', city: '', state: '', region: '', service: '', product: '', profile: '', needs: '',
  preferences: '', level: 'standard', limit: 10, newOnly: false, onlyContact: false,
}
export type Evidence = { kind: string; url: string; fact: string; publishedOn: string | null }
export type Manual = { name: string; website: string; address: string; phone: string; email: string; evidence: Evidence[] }
export const emptyEvidence = (): Evidence => ({ kind: 'identity', fact: '', url: '', publishedOn: '' })
export const emptyManual = (): Manual => ({ name: '', website: '', address: '', phone: '', email: '', evidence: [emptyEvidence()] })
export type Outreach = { diagnosis: string; service: string; rationale: string; source: string; subject: string; whatsapp: string; email: string; next: string }
export type Opportunity = {
  id: string; client_id: string | null; decision: 'favorite' | 'dismissed' | null; reason: string | null; outreach: Outreach | null
  score: { value: number; priority: string; dimensions: Record<string, number>; qualification?: string } | null
  data: { name: string; address: string; website: string | null; source: string; sourceKey: string
    sourceUrl: string; checkedAt: string; evidence: Evidence[]; phone: string | null; email: string | null
    activity?: string; confidence?: 'mapped' | 'verified'; provenance?: { source: string; url: string }[] }
}
export const isQualified = (item: Opportunity) => Boolean(item.score && (item.score.qualification
  ? item.score.qualification !== 'potential' : item.score.value >= 50 && item.score.priority !== 'potential'))
export type History = { id: string; criteria: Criteria; status: string; detail: string | null; created_at: string }
export type Results = History & { items: Opportunity[] }
export type Availability = { local: boolean; smart: boolean; approach: boolean; localSource: string }
export const locationName = (criteria: Criteria) => [criteria.city, criteria.state, criteria.region].filter(Boolean).join(' · ')
export const errorText = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a operação.'
export const localDate = (value: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(value.length === 10 ? value + 'T12:00:00Z' : value))

export function safeLink(value: string | null | undefined) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}
