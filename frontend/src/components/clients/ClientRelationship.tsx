import { CalendarClock, Check, NotebookPen } from 'lucide-react'
import { useRef, useState } from 'react'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { APP_TIME_ZONE, localDateTimeToIso } from '@/lib/time'

interface Relationship {
  notes: { id: string; body: string; created_at: string }[]
  nextAction: { id: string; title: string; due_at: string; completed: boolean } | null
}

const timestamp = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' })

export default function ClientRelationship({ clientId, onOpenAgenda }: {
  clientId: string
  onOpenAgenda?: (reminderId: string) => void
}) {
  const path = '/api/v1/crm/relationships/' + encodeURIComponent(clientId)
  const remote = useRemote<Relationship>(path)
  const [note, setNote] = useState('')
  const [action, setAction] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const submitting = useRef(false)
  const nextAction = remote.data?.nextAction

  async function save(kind: 'notes' | 'next-action' | 'complete') {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setNotice(null)
    try {
      if (kind === 'notes') {
        if (!note.trim()) throw new Error('Escreva a nota antes de salvar.')
        await api.post(path + '/notes', { body: note.trim() })
        setNote('')
        setNotice({ kind: 'success', text: 'Nota adicionada.' })
      } else if (kind === 'next-action') {
        if (!action.trim()) throw new Error('Informe o título da próxima ação.')
        await api.post(path + '/next-action', { title: action.trim(), due_at: localDateTimeToIso(due) })
        setAction('')
        setDue('')
        setNotice({ kind: 'success', text: 'Próxima ação agendada.' })
      } else if (nextAction) {
        await api.patch('/api/v1/reminders/' + encodeURIComponent(nextAction.id), { completed: true })
        setNotice({ kind: 'success', text: 'Próxima ação concluída.' })
      }
    } catch (caught) {
      setNotice({ kind: 'error', text: caught instanceof Error ? caught.message : 'Não foi possível salvar.' })
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  if (remote.loading && !remote.data) return <div className="clients-surface"><LoadingState /></div>
  if (remote.error) return <div className="clients-surface"><ErrorState message={remote.error} retry={remote.reload} /></div>

  return <>
    {notice && <p className={notice.kind === 'error' ? 'form-error clients-error' : 'clients-feedback'}
      role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>}
    <div className="clients-relationship">
      <section className="clients-surface clients-section">
        <h2><NotebookPen size={18} aria-hidden="true" /> Notas do relacionamento</h2>
        <form className="crm-form" onSubmit={event => { event.preventDefault(); void save('notes') }}>
          <label>Nova nota<textarea required rows={3} maxLength={10000} value={note}
            onChange={event => setNote(event.target.value)} placeholder="O que foi conversado ou combinado?" /></label>
          <button type="submit" className="button button-secondary clients-fit" disabled={busy}>Adicionar nota</button>
        </form>
        {remote.data?.notes.length ? <ol className="clients-note-list">{remote.data.notes.map(item =>
          <li key={item.id}><time dateTime={item.created_at}>{timestamp.format(new Date(item.created_at))}</time><p>{item.body}</p></li>
        )}</ol> : <EmptyState title="Nenhuma nota registrada" text="Registre uma nota para manter o histórico deste contato." />}
      </section>
      <section className="clients-surface clients-section">
        <h2><CalendarClock size={18} aria-hidden="true" /> Próxima ação</h2>
        {nextAction ? <div className="clients-next-action">
          <div><strong>{nextAction.title}</strong>
            <time dateTime={nextAction.due_at}>{timestamp.format(new Date(nextAction.due_at))}</time>
          </div>
          <div className="clients-actions">
            {nextAction.completed ? <span className="status-pill status-paid"><Check size={14} /> Concluída</span> :
              <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => void save('complete')}>Concluir ação</button>}
            {onOpenAgenda && <button type="button" className="button button-secondary button-small" onClick={() => onOpenAgenda(nextAction.id)}>Abrir na agenda</button>}
          </div>
        </div> : <p className="clients-muted">Nenhuma próxima ação registrada.</p>}
        <form className="crm-form" onSubmit={event => { event.preventDefault(); void save('next-action') }}>
          <label>Título da ação<input required maxLength={240} value={action}
            onChange={event => setAction(event.target.value)} placeholder="Ex.: Retornar sobre a proposta" /></label>
          <label>Data e horário de Brasília<input type="datetime-local" required value={due} onChange={event => setDue(event.target.value)} /></label>
          <button type="submit" className="button button-secondary clients-fit" disabled={busy}>
            {nextAction && !nextAction.completed ? 'Substituir próxima ação' : 'Agendar próxima ação'}
          </button>
        </form>
      </section>
    </div>
  </>
}
