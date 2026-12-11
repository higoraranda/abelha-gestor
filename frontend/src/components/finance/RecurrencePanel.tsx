import { ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { civilDate, money, today } from '@/types/crm'
import type { FinanceRecurrence } from '@/types'
import { frequencies, incomeCategories } from './incomeLabels'

const statuses = { active: 'Ativa', paused: 'Pausada', cancelled: 'Cancelada' }
export type RecurrenceAction = 'pause' | 'resume' | 'cancel'

export default function RecurrencePanel({ onEdit, onAction }: {
  onEdit: (entry: FinanceRecurrence) => void
  onAction: (action: RecurrenceAction, entry: FinanceRecurrence) => void
}) {
  const rules = useRemote<FinanceRecurrence[]>('/api/v1/finance/recurrences')
  const date = today()
  return <section aria-label="Receitas recorrentes" aria-busy={rules.loading}>
    {rules.error && <ErrorState message={rules.error} retry={rules.reload} />}
    {rules.loading && !rules.data && <LoadingState />}
    {!rules.error && rules.data?.length === 0 && <div className="finance-empty"><strong>Nenhuma recorrência cadastrada</strong></div>}
    {!!rules.data?.length && <ul className="finance-income-list">{rules.data.map(entry => {
      const ended = !!entry.endDate && entry.endDate < date
      const active = entry.status === 'active' && !ended
      return <li key={entry.id} className="finance-income-row">
        <div>
          <strong>{entry.description}</strong>
          <small>{[frequencies[entry.frequency], entry.clientName, incomeCategories[entry.category]].filter(Boolean).join(' · ')}</small>
          <small>{civilDate(entry.firstDueDate)}{entry.endDate ? ' a ' + civilDate(entry.endDate) : ''}</small>
        </div>
        <div>
          <strong>{money(entry.amount)}</strong>
          <span className={`finance-status status-${active ? 'paid' : 'cancelled'}`}>
            <i aria-hidden="true" />{ended && entry.status !== 'cancelled' ? 'Encerrada' : statuses[entry.status]}
          </span>
        </div>
        {entry.status !== 'cancelled' && <div className="finance-income-actions">
          <button type="button" className="button button-quiet button-small" onClick={() => onEdit(entry)}>Editar</button>
          {!ended && <button type="button" className="button button-secondary button-small" onClick={() => onAction(active ? 'pause' : 'resume', entry)}>
            {active ? 'Pausar' : 'Reativar'}
          </button>}
          <button type="button" className="button button-quiet button-small" onClick={() => onAction('cancel', entry)}>Cancelar recorrência</button>
        </div>}
      </li>
    })}</ul>}
  </section>
}
