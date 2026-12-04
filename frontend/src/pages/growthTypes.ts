import type { Stage } from '@/types/crm'
import type { Evidence } from './leadIntelligence'

export const growthPath = '/api/v1/prospecting/growth'
export type Kind = 'profile' | 'sequence' | 'playbook' | 'objection'
export type DocumentKind = 'approach' | 'sales' | 'magnet'
export const growthTools = ['Diagnóstico', 'Abordagem', 'Acompanhamento', 'Negociação', 'Material'] as const
export type GrowthTool = typeof growthTools[number]
export type ManualPriority = 'high' | 'medium' | 'low'
export type TemplateData = {
  serviceId?: string | null; niche?: string; city?: string; state?: string; region?: string; service?: string
  profile?: string; needs?: string; advantages?: string; evidence?: string; disqualification?: string; channels?: string; objective?: string
  offsets?: number[]; messages?: string[]; response?: string; profileId?: string | null; sequenceId?: string | null
  objectionId?: string | null; tone?: string; questions?: string; arguments?: string; magnet?: string
}
export type Template = { id: string; kind: Kind; name: string; data: TemplateData; revision: number }
export type Library = { templates: Template[]; services: {id:string;name:string}[]; sequences: boolean; magnets: boolean }
export type Event = { id: string; kind: string; data: {document?: DocumentKind; body?: string; note?: string; channel?: string}; at: string }
export type QueueItem = {
  id: string; title: string; stage: Stage; client_id: string; client_name: string | null
  due_at: string | null; reminder_id?: string | null; blocked: boolean; refused?: boolean
  priority: { order: number; label: string; kind?: string } | null
  manual_priority?: ManualPriority | null; plan_state?: 'complete' | 'dismissed' | null
  commercial_note?: string | null
  commercial_service?: string | null
}
export type Detail = QueueItem & {
  profile_id: string | null; lead_id: string | null; profile: TemplateData | null; strategy: string | null
  sequence: {status:string; step:number; dueAt:string|null; offsets:number[]; messages?:string[]} | null
  leads: {id:string; name:string; source:string}[]
  proposals: {id:string;title:string;status?:string}[]
  events: Event[]
  diagnosis: { source:string|null;website:string|null;address:string|null; facts:Evidence[];explicit:Evidence[];observations:Evidence[]
    score:{value:number;qualification:string;dimensions?:Record<string,number>}|null; inference:string; benefit:string; unknown:string; questions:string[];next:string
    publicContact:{email:string|null;phone:string|null}|null }
}
export const templateTitles: Record<Kind,string> = { profile:'Perfis de cliente ideal', sequence:'Sequências', playbook:'Playbooks', objection:'Objeções' }
export const toneOptions = { consultative:'Consultiva', direct:'Objetiva', informal:'Informal', formal:'Formal', observed:'Oportunidade observada' }
export const magnetOptions = ['Presença digital','Automação','Atendimento','Implantação de CRM','Avaliação de processos','Mini auditoria de site','Transformação digital']
export const documentTitles: Record<DocumentKind,string> = { approach:'Abordagem', sales:'Negociação', magnet:'Material comercial' }
export const eventTitles: Record<string,string> = {
  configure:'Contexto atualizado', generate:'Rascunho preparado', save:'Versão salva', enroll:'Sequência vinculada', pause:'Sequência pausada',
  resume:'Sequência retomada', cancel:'Sequência cancelada', reschedule:'Prazo alterado', sent:'Envio confirmado', reply:'Resposta registrada',
  no_reply:'Sem resposta', refused:'Recusa registrada', no_contact:'Pedido de não contato', meeting:'Reunião registrada',
  set_priority:'Prioridade atualizada', plan_schedule:'Ação agendada', plan_complete:'Ação concluída', plan_dismiss:'Ação dispensada',
}
export const manualPriorityLabels: Record<ManualPriority, string> = { high: 'Alta', medium: 'Média', low: 'Baixa' }
export const formatDate = (value: string) => new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value))
export const formatError = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível concluir a operação.'
