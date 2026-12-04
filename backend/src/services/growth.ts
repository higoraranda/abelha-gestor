import { businessDay } from './crm'
import { approach, scoreLead, type Opportunity } from './lead-intelligence'
import { InputError } from './personal'

export type Sequence = {
  status: 'waiting' | 'active' | 'paused' | 'review' | 'complete' | 'cancelled'
  offsets: number[]
  messages?: string[]
  step: number
  startedAt: string | null
  dueAt: string | null
}

export const initialCadence = {
  offsets: [0, 3, 7, 14],
  messages: ['Contexto e pergunta inicial', 'Retomar em uma frase', 'Compartilhar um recurso pertinente', 'Encerrar a tentativa com respeito'],
}

export function cadenceOffsets(value: unknown): number[] {
  if (!Array.isArray(value) || !value.length || value.length > 12 || value[0] !== 0 ||
      value.some((day, index) => !Number.isInteger(day) || day > 180 || day < 0 || (index > 0 && day <= value[index - 1]))) {
    throw new InputError('Informe dias crescentes, começando em 0, com até 12 etapas e 180 dias.')
  }
  return value
}

const day = 86_400_000

export function advanceSequence(sequence: Sequence, event: string, at: string, override?: string): Sequence {
  const { status, startedAt, step, offsets } = sequence
  if (['complete','cancelled'].includes(status)) return sequence
  const suspended = (next: Sequence['status']): Sequence => ({ ...sequence, status: next, dueAt: null })
  if (['cancel','refused','no_contact'].includes(event)) return suspended('cancelled')
  if (event === 'reply') return suspended('review')
  if (event === 'pause' && status === 'active') return suspended('paused')
  if (event === 'resume' && ['paused','review'].includes(status)) {
    return { ...sequence, status: startedAt ? 'active' : 'waiting', dueAt: startedAt ? override ?? at : null }
  }
  if (event === 'reschedule' && status === 'active' && override) return { ...sequence, dueAt: override }
  if (event === 'sent') {
    if (status !== 'waiting' && status !== 'active') throw new InputError('Retome a sequência antes de registrar o envio.', 409)
    const start = startedAt ?? at
    const next = step + 1
    const due = offsets[next]
    const time = due === undefined ? null : new Date(Math.max(
      Date.parse(start) + due * day, Date.parse(at) + (due - offsets[step]) * day,
    )).toISOString()
    return { ...sequence, startedAt: start, step: next, status: time ? 'active' : 'complete', dueAt: time }
  }
  if (['pause','resume','reschedule'].includes(event)) throw new InputError('A ação não está disponível na etapa atual da sequência.', 409)
  return sequence
}

export function diagnose(name: string, service: string, lead: Opportunity | null) {
  const evidence = lead?.evidence ?? []
  const facts = evidence.filter(item => ['identity','contact','change'].includes(item.kind))
  const explicit = evidence.filter(item => item.kind === 'request')
  const observations = evidence.filter(item => ['pain','workaround'].includes(item.kind))
  return {
    company: name, service, source: lead?.sourceUrl ?? null, address: lead?.address ?? null, website: lead?.website ?? null,
    facts, explicit, observations, score: lead && service ? scoreLead(lead, service) : null,
    inference: service ? 'Avaliar se ' + service + ' se encaixa no processo e nas prioridades da empresa.' : 'Selecionar um serviço para avaliar compatibilidade.',
    benefit: service ? 'Definir em conversa se a solução pode reduzir atrito ou liberar tempo na rotina.' : '',
    unknown: 'Prioridade, ferramentas atuais, impacto, responsáveis e orçamento.',
    questions: ['Como funciona o processo hoje?', 'Qual etapa você gostaria de simplificar?', 'Como saberíamos que uma mudança funcionou?'],
    next: explicit.length || observations.length ? 'Confira a fonte e valide o contexto em uma conversa.' : 'Confirme o contexto e encontre um canal comercial antes de abordar.',
    publicContact: evidence.some(item => item.kind === 'contact') ? { email: lead?.email ?? null, phone: lead?.phone ?? null } : null,
  }
}

export const tones = ['consultative','direct','informal','formal','observed'] as const
export const approachPurposes = ['first','follow_up','resume','proposal','objection'] as const
export const approachChannels = ['whatsapp','email','instagram'] as const
type ApproachContext = { purpose: string; contact: string | null; proposal: string | null; objection: string }

export function draftApproach(name: string, service: string, lead: Opportunity | null, tone: string, context: ApproachContext) {
  const greeting = tone === 'formal' ? 'Prezada equipe da ' : tone === 'informal' ? 'Oi, pessoal da ' : 'Olá, equipe da '
  const introduction = tone === 'direct' ? 'Trabalho com ' + service + ' e gostaria de entender se isso faz sentido para vocês.'
    : 'Trabalho com ' + service + ' e gostaria de entender como vocês organizam esse processo hoje.'
  let message = introduction
  let ask = 'Faz sentido conversar brevemente nesta semana?'
  if (tone === 'observed' && context.purpose === 'first') {
    if (!lead) throw new InputError('Vincule uma evidência comercial para usar esta abordagem.', 422)
    message = 'Encontrei esta informação pública sobre a empresa: ' + approach(lead, service).diagnosis +
      ' Trabalho com ' + service + ' e gostaria de confirmar se esse assunto continua em pauta.'
  }
  if (context.purpose === 'follow_up' || context.purpose === 'resume') {
    if (!context.contact) throw new InputError('Registre um contato antes de preparar uma retomada.',409)
    const opening = context.contact === 'meeting' ? 'Retomo nossa reunião sobre ' : context.contact === 'reply' ?
      'Retomo nossa conversa sobre ' : 'Retomo meu contato sobre '
    message = opening + service + '.'
    ask = context.purpose === 'resume' ? 'Esse tema voltou a ser prioridade ou é melhor retomarmos em outro momento?' :
      'Há algum ponto que eu possa esclarecer para ajudar na avaliação?'
  }
  if (context.purpose === 'proposal') {
    if (!context.proposal) throw new InputError('Crie ou vincule uma proposta antes de preparar a apresentação.',409)
    message = 'Preparei a proposta '+context.proposal+' sobre '+service+'.'
    ask = 'Podemos revisar o escopo e confirmar o próximo passo?'
  }
  if (context.purpose === 'objection') {
    if (!context.objection) throw new InputError('Informe qual objeção foi apresentada.')
    message = 'Obrigado pelo retorno sobre '+service+'. Gostaria de entender melhor o ponto que vocês levantaram.'
    ask = 'Podemos conversar sobre '+context.objection+' antes de revisar a proposta?'
  }
  const opening = greeting + name + '!'
  const question = 'Como funciona o processo hoje e o que vocês gostariam de melhorar primeiro?'
  return {
    subject: (context.proposal ?? service) + ' · ' + name,
    whatsapp: opening + ' ' + message + ' ' + ask,
    instagram: opening + ' ' + message + ' ' + ask,
    email: opening + '\n\n' + message + '\n\n' + ask,
    introduction: opening + ' ' + message,
    invitation: ask, questions: question,
  }
}

export function salesPreparation(service: string, objection: string, response: string) {
  return [
    'Objetivo da negociação\nValidar quais resultados a equipe espera de ' + service + ' e como avaliar o escopo.',
    'Descoberta\nQuem usa o processo? Onde ele exige mais esforço? Quem participa da decisão?',
    'Demonstração\nUse um cenário do cliente já confirmado. Mostre o fluxo atual, a alternativa e como validar o resultado.',
    'Comparação\nCompare continuidade, implantação e manutenção com critérios acordados com o cliente.',
    'Objeção\n' + objection + '\n' + response,
    'Resumo e próximos passos\nRegistre dúvidas, decisões, responsáveis e data da próxima conversa. Revise a proposta com o escopo acordado.',
  ].join('\n\n')
}

export function leadMagnet(kind: string, audience: string, service: string, lead: Opportunity | null) {
  const items: Record<string, string[]> = {
    'Presença digital': ['Localizar canais públicos', 'Conferir informações institucionais', 'Revisar o caminho para contato'],
    'Automação': ['Mapear tarefas repetitivas', 'Identificar entradas e exceções', 'Escolher uma rotina para testar'],
    'Atendimento': ['Mapear canais', 'Levantar dúvidas recorrentes', 'Definir responsáveis e critérios de encaminhamento'],
    'Implantação de CRM': ['Definir fases e responsáveis', 'Revisar a origem dos contatos', 'Planejar migração e treinamento'],
    'Avaliação de processos': ['Mapear etapa inicial e resultado', 'Registrar dependências', 'Combinar critérios de melhoria'],
    'Mini auditoria de site': ['Verificar navegação e contato', 'Medir desempenho em dispositivos reais', 'Avaliar acessibilidade com navegação por teclado'],
    'Transformação digital': ['Inventariar ferramentas', 'Priorizar um processo', 'Definir um piloto e critérios de avaliação'],
  }
  if (!Object.hasOwn(items, kind)) throw new InputError('Selecione um modelo de material.')
  const evidence = lead?.evidence.map(item => '• ' + item.fact + ' (' + item.url + ')').join('\n')
  return [
    kind + ' · ' + audience, 'Objetivo\nPreparar uma avaliação inicial de ' + service + '.',
    'Informações já registradas\n' + (evidence || 'Nenhuma evidência registrada para esta avaliação.'),
    'Pontos para investigar\n' + items[kind].map(item => '□ ' + item).join('\n'),
    'Próximo passo\nEscolher um ponto para validar e combinar como descrever o resultado.',
  ].join('\n\n')
}

export function priority(row: { blocked: boolean; stage: string; last_kind: string | null; due_at: Date | string | null;
  sent_at: Date | string | null; updated_at: Date | string; refused?: boolean; plan_state?: string | null;
  manual_priority?: string | null }, now = new Date()) {
  if (row.blocked || row.refused || row.plan_state || ['lost','won'].includes(row.stage) || row.last_kind === 'refused') return null
  if (row.due_at) return businessDay(new Date(row.due_at)) <= businessDay(now)
    ? { order: 1, kind: 'followup', label: 'Realizar acompanhamento' } : null
  if (row.last_kind === 'reply') return { order: 0, kind: 'reply', label: 'Responder ao contato' }
  const manualOrder = row.manual_priority === 'high' ? -0.5 : row.manual_priority === 'low' ? 0.5 : 0
  if (row.sent_at) return { order: 2 + manualOrder, kind: 'proposal', label: 'Acompanhar proposta enviada' }
  if (now.valueOf() - new Date(row.updated_at).valueOf() >= 7 * day && row.last_kind) {
    return { order: 3 + manualOrder, kind: 'stale', label: 'Revisar oportunidade sem movimentação' }
  }
  if (['negotiation','closing','proposal'].includes(row.stage)) {
    return { order: 4 + manualOrder, kind: 'negotiation', label: 'Preparar próximo passo da negociação' }
  }
  if (!row.last_kind) return { order: 5 + manualOrder, kind: 'approach', label: 'Preparar primeira abordagem' }
  return null
}
