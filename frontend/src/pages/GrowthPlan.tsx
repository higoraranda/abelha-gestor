import { useRef, useState, type FormEvent } from 'react'
import { useRemote } from '@/hooks/useRemote'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { localDateTimeToIso } from '@/lib/time'
import { STAGE_LABELS } from '@/types/crm'
import { eventTitles, formatDate, formatError, growthPath, manualPriorityLabels, type GrowthTool, type QueueItem } from './growthTypes'

const actionTools: Record<string, GrowthTool> = {
  reply: 'Acompanhamento', followup: 'Acompanhamento', approach: 'Abordagem',
  negotiation: 'Negociação', proposal: 'Negociação', stale: 'Acompanhamento',
}
type Action = 'plan_complete' | 'plan_dismiss' | 'plan_schedule'

export default function GrowthPlan({ onOpportunity, onPipeline }: {
  onOpportunity: (id: string, tool?: GrowthTool) => void
  onPipeline: () => void
}) {
  const queue = useRemote<QueueItem[]>(growthPath)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [schedule, setSchedule] = useState<QueueItem | null>(null)
  const [due, setDue] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const pending = useRef<{ signature: string; id: string } | null>(null)
  const locked = useRef(false)
  const term = query.trim().toLocaleLowerCase('pt-BR')
  const matches = (queue.data ?? []).filter(item => (showAll || item.priority) &&
    [item.title, item.client_name].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR').includes(term))

  async function update(item: QueueItem, kind: Action, data: { dueAt?: string } = {}) {
    if (locked.current) return
    locked.current = true
    setBusyId(item.id)
    setError('')
    setFeedback('')
    try {
      const signature = JSON.stringify([item.id, kind, data])
      if (pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() }
      await api.post(growthPath + '/opportunities/' + encodeURIComponent(item.id) + '/events', { kind, id: pending.current.id, data })
      pending.current = null
      if (kind === 'plan_schedule') setSchedule(null)
      setFeedback(`${eventTitles[kind]} para ${item.title}.`)
    } catch (error) {
      setError(formatError(error))
    } finally {
      locked.current = false
      setBusyId(null)
    }
  }

  function scheduleAction(event: FormEvent) {
    event.preventDefault()
    if (!schedule) return
    try {
      void update(schedule, 'plan_schedule', { dueAt: localDateTimeToIso(due) })
    } catch (error) {
      setError(formatError(error))
    }
  }

  return <section className="growth-stack" aria-labelledby="growth-plan-title">
    <div className="growth-section-heading">
      <div><h2 id="growth-plan-title">Plano de ação</h2><p>Organize seus próximos contatos a partir da Agenda e do Pipeline.</p></div>
      <button className="button button-secondary" onClick={onPipeline}>Abrir Pipeline</button>
    </div>
    <div className="growth-toolbar">
      <label>Buscar oportunidade<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Empresa ou oportunidade" /></label>
      <div className="crm-tabs growth-tabs" role="group" aria-label="Filtro do plano">
        <button aria-pressed={!showAll} onClick={() => setShowAll(false)}>Hoje</button>
        <button aria-pressed={showAll} onClick={() => setShowAll(true)}>Todas as oportunidades</button>
      </div>
    </div>
    {error && !schedule && <p role="alert" className="form-error">{error}</p>}
    <div className="growth-plan-feedback" role="status">{feedback && <p className="form-success">{feedback}</p>}</div>
    {(queue.data?.length ?? 0) >= 200 && <p className="page-subtitle">O Growth exibe até 200 oportunidades por prioridade. Consulte o Pipeline para acessar a lista completa.</p>}
    {queue.error ? <ErrorState message={queue.error} retry={queue.reload} /> : queue.loading && !queue.data ? <LoadingState /> :
      matches.length ? <ul className="crm-panel growth-list growth-plan-list">{matches.map(item => <li className="growth-row growth-plan-row" key={item.id}>
        <div>
          <p className="growth-plan-meta">{[item.client_name, STAGE_LABELS[item.stage], item.manual_priority && `Prioridade ${manualPriorityLabels[item.manual_priority].toLowerCase()}`].filter(Boolean).join(' · ')}</p>
          <h3>{item.title}</h3>
          {item.priority && <p>{item.priority.label}</p>}
          {item.due_at && <p>Prazo <time dateTime={item.due_at}>{formatDate(item.due_at)}</time></p>}
          {item.plan_state && !item.priority && <p>{item.plan_state === 'complete' ? 'Ação concluída' : 'Ação dispensada'}</p>}
        </div>
        <div className="growth-actions" role="group" aria-label={`Ações para ${item.title}`}>
          {item.priority ? <>
            <button className="button button-primary button-small" disabled={!!busyId} onClick={() => onOpportunity(item.id, actionTools[item.priority?.kind ?? ''])}>Iniciar</button>
            <button className="button button-secondary button-small" disabled={!!busyId} onClick={() => void update(item, 'plan_complete')}>Concluir</button>
            <button className="button button-secondary button-small" disabled={!!busyId} onClick={() => {
              setError(''); setDue(''); setSchedule(item)
            }}>Reagendar</button>
            <button className="text-button" disabled={!!busyId} onClick={() => void update(item, 'plan_dismiss')}>Dispensar</button>
          </> : <button className="button button-secondary button-small" disabled={!!busyId} onClick={() => onOpportunity(item.id)}>Ver oportunidade</button>}
        </div>
      </li>)}</ul> : <div className="crm-panel">
        <EmptyState title={term ? 'Nenhuma oportunidade encontrada' : showAll ? 'Nenhuma oportunidade cadastrada' : 'Sem ações para hoje'}
          text={term ? 'Tente outro nome de cliente ou oportunidade.' : showAll ? 'Cadastre uma oportunidade no Pipeline.' : 'Consulte as oportunidades para revisar seus próximos passos.'}>
          {!term && !showAll && <button className="button button-secondary" onClick={() => setShowAll(true)}>Ver oportunidades</button>}
        </EmptyState>
      </div>}
    {schedule && <Modal title="Reagendar ação" description={schedule.title} onClose={() => { if (!locked.current) setSchedule(null) }}>
      <form className="crm-form" onSubmit={scheduleAction}>
        <label>Novo prazo (Brasília)<input type="datetime-local" required value={due} onChange={event => setDue(event.target.value)} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <footer><button className="button button-primary" disabled={!!busyId}>{busyId ? 'Salvando…' : 'Salvar novo prazo'}</button></footer>
      </form>
    </Modal>}
  </section>
}
