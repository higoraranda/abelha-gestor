import { useMemo, useState } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Pencil, Plus, Trash2, UserRound } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { today as brazilToday } from '@/types/crm'
import { api } from '@/lib/api'
import { agendaDate, agendaTime, rescheduledAgendaTime, shiftAgendaDate, weekDateKeys } from '@/lib/time'
import type { Client, Reminder } from '@/types'
import AppointmentModal from '@/components/agenda/AppointmentModal'
import './AgendaPage.css'

interface Props {
  focusId?: string
  clients: Client[]
  reminders: Reminder[]
  onRemindersChange: () => void
  onGrowth?: (id: string) => void
}

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const longDateFormatter = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: 'UTC' })
const shortDateFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const reminderDragType = 'application/x-abelha-agenda'
const civilDate = (value: string) => new Date(value + 'T00:00:00Z')

export default function AgendaPage({ clients, reminders, onRemindersChange, focusId, onGrowth }: Props) {
  const today = brazilToday()
  const focused = focusId ? reminders.find(reminder => reminder.id === focusId) : undefined
  const [selectedDate, setSelectedDate] = useState(() => focused ? agendaDate(focused.dueAt) : today)
  const [mode, setMode] = useState<'month' | 'week'>('month')
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<Reminder | null>(null)
  const [form, setForm] = useState<{ appointment?: Reminder } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [dropDate, setDropDate] = useState<string | null>(null)

  const monthStart = selectedDate.slice(0, 7) + '-01'
  const week = weekDateKeys(selectedDate)
  const firstCalendarDate = weekDateKeys(monthStart)[0]
  const calendarDays = mode === 'week' ? week : Array.from({ length: 42 }, (_, index) => shiftAgendaDate(firstCalendarDate, index))
  const remindersByDay = useMemo(() => {
    const groups: Record<string, Reminder[]> = {}
    for (const reminder of reminders) {
      const key = agendaDate(reminder.dueAt)
      const group = groups[key] ??= []
      group.push(reminder)
    }
    for (const group of Object.values(groups)) group.sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
    return groups
  }, [reminders])
  const selectedReminders = remindersByDay[selectedDate] ?? []
  const todayCount = (remindersByDay[today] ?? []).length
  const weekCount = week.reduce((count, key) => count + (remindersByDay[key]?.length ?? 0), 0)
  const overdueCount = Object.entries(remindersByDay).filter(([day]) => day < today)
    .reduce((count, [, records]) => count + records.filter(reminder => !reminder.completed).length, 0)
  const clientNames = useMemo(() => new Map(clients.map(client => [client.id, client.name ?? client.whatsapp ?? 'Cliente sem nome'])), [clients])

  function step(offset: number) {
    if (mode === 'week') {
      setSelectedDate(current => shiftAgendaDate(current, offset * 7))
      return
    }
    const month = civilDate(monthStart)
    month.setUTCMonth(month.getUTCMonth() + offset)
    setSelectedDate(month.toISOString().slice(0, 10))
  }

  async function updateReminder(reminder: Reminder, changes: { completed?: boolean; due_at?: string }, destination?: string) {
    if (busyId) return
    setError('')
    setBusyId(reminder.id)
    try {
      await api.patch<Reminder>('/api/v1/reminders/' + reminder.id, changes)
      if (destination) setSelectedDate(destination)
      onRemindersChange()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar a agenda.')
    } finally {
      setBusyId(null)
    }
  }

  async function removeReminder(reminder: Reminder) {
    if (busyId) return
    setError('')
    setBusyId(reminder.id)
    try {
      await api.delete<void>('/api/v1/reminders/' + reminder.id)
      setRemoving(null)
      onRemindersChange()
    } catch (caught) {
      setRemoving(null)
      setError(caught instanceof Error ? caught.message : 'Não foi possível excluir o compromisso.')
    } finally {
      setBusyId(null)
    }
  }

  function reschedule(event: React.DragEvent, day: string) {
    event.preventDefault()
    setDropDate(null)
    const id = event.dataTransfer.getData(reminderDragType)
    const reminder = reminders.find(item => item.id === id)
    if (!reminder || reminder.linkedType === 'growth' || agendaDate(reminder.dueAt) === day) return
    const dueAt = rescheduledAgendaTime(reminder.dueAt, day)
    void updateReminder(reminder, { due_at: dueAt }, day)
  }

  const periodLabel = mode === 'month'
    ? monthFormatter.format(civilDate(monthStart))
    : shortDateFormatter.format(civilDate(week[0])) + ' a ' + shortDateFormatter.format(civilDate(week[6]))

  return (
    <div className="module-page agenda-page">
      <header className="page-heading agenda-heading">
        <div><h1>Agenda</h1><p className="page-subtitle">Compromissos e retornos no horário de Brasília.</p></div>
        <section className="agenda-summary" aria-label="Resumo da agenda">
          <div><span><CalendarDays size={18} aria-hidden="true" /></span><p><strong>{todayCount}</strong><small>hoje</small></p></div>
          <div><span><CalendarDays size={18} aria-hidden="true" /></span><p><strong>{weekCount}</strong><small>na semana selecionada</small></p></div>
          <div><span><Clock3 size={18} aria-hidden="true" /></span><p><strong>{overdueCount}</strong><small>atrasados</small></p></div>
        </section>
        <button type="button" className="button button-primary" onClick={() => setForm({})}><Plus size={17} aria-hidden="true" /> Novo compromisso</button>
      </header>
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="agenda-layout">
        <section className="calendar-panel" aria-label="Calendário">
          <div className="calendar-toolbar">
            <div className="calendar-period">
              <button type="button" className="icon-button" onClick={() => step(-1)} aria-label={mode === 'week' ? 'Semana anterior' : 'Mês anterior'}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" className="icon-button" onClick={() => step(1)} aria-label={mode === 'week' ? 'Próxima semana' : 'Próximo mês'}><ChevronRight size={17} aria-hidden="true" /></button>
              <h2 aria-live="polite">{periodLabel}</h2>
            </div>
            <div className="calendar-modes">
              <button type="button" className="button button-secondary button-small" onClick={() => setSelectedDate(today)}>Hoje</button>
              <div className="crm-tabs" role="group" aria-label="Visualização do calendário">
                <button type="button" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>Mês</button>
                <button type="button" aria-pressed={mode === 'week'} onClick={() => setMode('week')}>Semana</button>
              </div>
            </div>
          </div>

          <div className="calendar-weekdays" aria-hidden="true">{WEEKDAYS.map(day => <span key={day}>{day}</span>)}</div>
          <div className={'calendar-grid' + (mode === 'week' ? ' calendar-grid-week' : '')}>
            {calendarDays.map(day => {
              const records = remindersByDay[day] ?? []
              const selected = day === selectedDate
              const classes = ['calendar-day', records.length > 0 && 'has-events', mode === 'month' && day.slice(0, 7) !== monthStart.slice(0, 7) && 'is-outside',
                day === today && 'is-today', selected && 'is-selected', day === dropDate && 'is-drop-target'].filter(Boolean).join(' ')
              return (
                <div key={day} className={classes} data-agenda-day={day}
                  onDragOver={event => {
                    if (!busyId && event.dataTransfer.types.includes(reminderDragType)) {
                      event.preventDefault()
                      setDropDate(day)
                    }
                  }}
                  onDrop={event => { if (event.dataTransfer.types.includes(reminderDragType)) reschedule(event, day) }}>
                  <button type="button" className="calendar-day-select" aria-pressed={selected}
                    aria-label={longDateFormatter.format(civilDate(day)) + ' · ' + records.length + ' compromisso(s)'}
                    onClick={() => setSelectedDate(day)}>
                    <span className="calendar-date-number">{Number(day.slice(-2))}</span>
                    {records.length > 0 && <small className="calendar-mobile-count" aria-hidden="true">{records.length}</small>}
                  </button>
                  <div className="calendar-events">
                    {(mode === 'week' ? records : records.slice(0, 2)).map(reminder => (
                      <button type="button" key={reminder.id} className={'calendar-event-chip' + (reminder.completed ? ' is-completed' : '')} data-kind={reminder.linkedType || 'independent'}
                        title={agendaTime(reminder.dueAt) + ' · ' + reminder.title}
                        draggable={reminder.linkedType !== 'growth' && !busyId}
                        onDragStart={event => {
                          event.dataTransfer.effectAllowed = 'move'
                          event.dataTransfer.setData(reminderDragType, reminder.id)
                        }}
                        onDragEnd={() => setDropDate(null)}
                        onClick={() => {
                          setSelectedDate(day)
                          if (reminder.linkedType !== 'growth') setForm({ appointment: reminder })
                        }}>
                        <span>{agendaTime(reminder.dueAt)} {reminder.title}</span>
                      </button>
                    ))}
                    {mode === 'month' && records.length > 2 && <small>+{records.length - 2}</small>}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <aside className="agenda-day-panel" aria-labelledby="selected-agenda-day">
          <div className="agenda-day-heading">
            <div><p className="panel-kicker">Dia selecionado</p><h2 id="selected-agenda-day">{longDateFormatter.format(civilDate(selectedDate))}</h2></div>
            <button type="button" className="icon-button" onClick={() => setForm({})} aria-label="Adicionar compromisso"><Plus size={17} aria-hidden="true" /></button>
          </div>
          {selectedReminders.length ? (
            <div className="agenda-event-list">
              {selectedReminders.map(reminder => (
                <article className={'agenda-event' + (reminder.completed ? ' is-completed' : '')} data-kind={reminder.linkedType || 'independent'} key={reminder.id}>
                  <div className="agenda-event-time"><Clock3 size={14} aria-hidden="true" /><strong>{agendaTime(reminder.dueAt)}</strong></div>
                  <div className="agenda-event-copy">
                    <h3>{reminder.title}</h3>
                    {reminder.linkedType === 'client' && reminder.linkedId && clientNames.has(reminder.linkedId) && <p><UserRound size={13} aria-hidden="true" /> {clientNames.get(reminder.linkedId)}</p>}
                    {reminder.description && <small>{reminder.description}</small>}
                  </div>
                  {reminder.linkedType === 'growth' ? (reminder.linkedId && onGrowth && (
                    <button type="button" className="button button-secondary button-small" onClick={() => onGrowth(reminder.linkedId!)}>Abrir no Growth</button>
                  )) : (
                    <div className="agenda-event-actions">
                      <button type="button" onClick={() => setForm({ appointment: reminder })} disabled={!!busyId} title="Editar compromisso" aria-label="Editar compromisso"><Pencil size={15} aria-hidden="true" /></button>
                      <button type="button" onClick={() => void updateReminder(reminder, { completed: !reminder.completed })} disabled={!!busyId} title={reminder.completed ? 'Reabrir compromisso' : 'Concluir compromisso'} aria-label={reminder.completed ? 'Reabrir compromisso' : 'Concluir compromisso'}><Check size={15} aria-hidden="true" /></button>
                      <button type="button" onClick={() => setRemoving(reminder)} disabled={!!busyId} title="Excluir compromisso" aria-label="Excluir compromisso"><Trash2 size={15} aria-hidden="true" /></button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="panel-empty compact-empty agenda-day-empty">
              <span className="empty-icon"><CalendarDays size={20} aria-hidden="true" /></span><strong>Dia livre</strong>
              <p>Nenhum compromisso agendado.</p>
              <button type="button" className="button button-secondary button-small" onClick={() => setForm({})}>Agendar</button>
            </div>
          )}
        </aside>
      </div>

      {removing && <Modal title="Excluir compromisso?" description={removing.title} onClose={() => { if (!busyId) setRemoving(null) }}>
        <div className="modal-actions">
          <button type="button" className="button button-secondary" disabled={!!busyId} onClick={() => setRemoving(null)}>Cancelar</button>
          <button type="button" className="button button-primary" disabled={!!busyId} onClick={() => void removeReminder(removing)}>Excluir compromisso</button>
        </div>
      </Modal>}
      {form && <AppointmentModal date={selectedDate} clients={clients} appointment={form.appointment}
        onClose={() => setForm(null)} onSaved={record => {
          setSelectedDate(agendaDate(record.dueAt))
          onRemindersChange()
        }} />}
    </div>
  )
}
