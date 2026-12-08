import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { agendaDate, agendaTime, localDateTimeToIso, rescheduledAgendaTime } from '@/lib/time'
import type { Client, Reminder } from '@/types'

interface Props {
  date: string
  clients: Client[]
  appointment?: Reminder
  onClose: () => void
  onSaved: (reminder: Reminder) => void
}

export default function AppointmentModal({ date, clients, appointment, onClose, onSaved }: Props) {
  const originalClient = appointment?.linkedType === 'client' ? appointment.linkedId ?? '' : ''
  const [form, setForm] = useState(() => ({
    title: appointment?.title ?? '',
    date: appointment ? agendaDate(appointment.dueAt) : date,
    time: appointment ? agendaTime(appointment.dueAt) : '09:00',
    clientId: originalClient,
    description: appointment?.description ?? '',
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function set(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
    setError(null)
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if(saving) return
    if (!form.title.trim()) {
      setError('Informe um título para o compromisso.')
      return
    }
    if (!form.date || !form.time) {
      setError('Informe a data e o horário.')
      return
    }

    setSaving(true)
    try {
      const sameTime = appointment && form.time === agendaTime(appointment.dueAt)
      const dueAt = sameTime
        ? rescheduledAgendaTime(appointment.dueAt, form.date)
        : localDateTimeToIso(form.date + 'T' + form.time)
      const fields = { title: form.title.trim(), description: form.description.trim() || null }
      const link = { linked_type: form.clientId ? 'client' : null, linked_id: form.clientId || null }
      const reminder = appointment
        ? await api.patch<Reminder>('/api/v1/reminders/' + appointment.id, {
          ...fields,
          ...(form.date !== agendaDate(appointment.dueAt) || !sameTime ? { due_at: dueAt } : {}),
          ...(form.clientId !== originalClient ? link : {}),
        })
        : await api.post<Reminder>('/api/v1/reminders', { ...fields, ...link, due_at: dueAt })

      onSaved(reminder)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar o compromisso.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={appointment ? "Editar compromisso" : "Novo compromisso"} description="Organize seus compromissos no horário de Brasília." onClose={()=>{if(!saving)onClose()}}>
        <form className="appointment-form" onSubmit={handleSubmit}>
          <div className="appointment-callout"><CalendarClock size={19} aria-hidden="true" /><span>O compromisso também aparecerá nos lembretes da visão geral.</span></div>
          <label className="form-field"><span>Título *</span><input autoFocus value={form.title} onChange={(event) => set('title', event.target.value)} placeholder="Ex.: Reunião de alinhamento" /></label>
          <div className="form-grid form-grid-two">
            <label className="form-field"><span>Data *</span><input type="date" value={form.date} onChange={(event) => set('date', event.target.value)} /></label>
            <label className="form-field"><span>Horário *</span><input type="time" value={form.time} onChange={(event) => set('time', event.target.value)} /></label>
          </div>
          <label className="form-field">
            <span>Cliente relacionado</span>
            <select value={form.clientId} onChange={(event) => set('clientId', event.target.value)}>
              <option value="">Nenhum cliente</option>
              {originalClient && !clients.some(client => client.id === originalClient) && <option value={originalClient}>Cliente vinculado</option>}
              {clients.map((client) => <option value={client.id} key={client.id}>{client.name ?? client.whatsapp ?? 'Cliente sem nome'}</option>)}
            </select>
          </label>
          <label className="form-field"><span>Observações</span><textarea rows={4} value={form.description} onChange={(event) => set('description', event.target.value)} placeholder="Pauta, local, link da reunião ou próximos passos..." /></label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="modal-actions">
            <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>Cancelar</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Salvando…' : appointment ? 'Salvar alterações' : 'Agendar'}</button>
          </div>
        </form>
    </Modal>
  )
}
