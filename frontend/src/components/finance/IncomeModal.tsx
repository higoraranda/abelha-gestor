import { useState, type FormEvent } from 'react'
import Modal from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { today } from '@/types/crm'
import type { FinanceRecurrence, Receivable } from '@/types'
import { frequencies, incomeCategories, type IncomeClient } from './incomeLabels'

export type IncomeEditor = { type: 'income'; entry?: Receivable } | { type: 'recurrences'; entry?: FinanceRecurrence }

export default function IncomeModal({ editor, clients, clientError, onRetryClients, onClose, onSaved }: {
  editor: IncomeEditor
  clients: IncomeClient[] | null
  clientError: string | null
  onRetryClients: () => void
  onClose: () => void
  onSaved: () => void
}) {
  const recurring = editor.type === 'recurrences'
  const entry = editor.entry
  const [status, setStatus] = useState(editor.type === 'income' && editor.entry?.status === 'paid' ? 'paid' : 'open')
  const [firstDue, setFirstDue] = useState(() => recurring ? editor.entry?.firstDueDate ?? today() : editor.entry?.dueDate ?? today())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const body = Object.fromEntries(new FormData(event.currentTarget))
    const amount = String(body.amount ?? '').trim().replace(',', '.')
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      setError('Informe um valor positivo com até duas casas decimais.')
      return
    }
    const route = '/api/v1/finance/' + editor.type
    setSaving(true)
    setError('')
    try {
      if (entry) await api.patch(route + '/' + entry.id, { ...body, amount, action: 'edit' })
      else await api.post(route, { ...body, amount })
      onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar.')
    } finally {
      setSaving(false)
    }
  }

  const title = recurring ? entry ? 'Editar recorrência' : 'Nova recorrência' : entry ? 'Editar entrada' : 'Registrar entrada'
  return (
    <Modal title={title} description={recurring && entry ? 'As mudanças se aplicam às próximas cobranças em aberto.' : undefined}
      onClose={() => { if (!saving) onClose() }}>
      <form className="expense-form" onSubmit={submit}>
        <label className="form-field"><span>Descrição</span><input name="description" defaultValue={entry?.description} required maxLength={500} autoFocus /></label>
        <div className="expense-form-grid">
          <label className="form-field"><span>{recurring ? 'Valor por ocorrência' : 'Valor'}</span>
            <input name="amount" inputMode="decimal" placeholder="0,00" defaultValue={entry?.amount.toFixed(2).replace('.', ',')} required />
          </label>
          <label className="form-field"><span>Categoria</span><select name="category" defaultValue={entry?.category ?? 'services'}>
            {Object.entries(incomeCategories).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
          <label className="form-field"><span>Cliente</span><select name="clientId" defaultValue={entry?.clientId ?? ''}>
            <option value="">Sem cliente</option>
            {entry?.clientId && !clients?.some(client => client.id === entry.clientId) &&
              <option value={entry.clientId}>{entry.clientName ?? 'Cliente vinculado'}</option>}
            {clients?.map(client => <option value={client.id} key={client.id}>{client.name ?? 'Cliente sem nome'}</option>)}
          </select></label>
          <label className="form-field"><span>{recurring ? 'Primeiro vencimento' : 'Vencimento'}</span>
            <input name={recurring ? 'firstDueDate' : 'dueDate'} type="date" value={firstDue} onChange={event => setFirstDue(event.target.value)} required />
          </label>
          {editor.type === 'recurrences' ? <>
            <label className="form-field"><span>Periodicidade</span><select name="frequency" defaultValue={editor.entry?.frequency ?? 'monthly'}>
              {Object.entries(frequencies).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
            <label className="form-field"><span>Encerramento opcional</span><input name="endDate" type="date" min={firstDue} defaultValue={editor.entry?.endDate ?? ''} /></label>
          </> : <>
            <label className="form-field"><span>Status</span><select name="status" value={status} onChange={event => setStatus(event.target.value)}>
              <option value="open">Pendente</option><option value="paid">Recebido</option>
            </select></label>
            {status === 'paid' && <label className="form-field"><span>Data do recebimento</span>
              <input name="paidAt" type="date" max={today()} defaultValue={editor.entry?.paidAt ?? today()} required />
            </label>}
          </>}
        </div>
        {clientError && <div className="finance-income-actions">
          <p className="form-error" role="alert">{clientError}</p>
          <button className="button button-secondary button-small" type="button" onClick={onRetryClients}>Tentar buscar clientes novamente</button>
        </div>}
        <label className="form-field"><span>Observações</span><textarea name="notes" rows={3} maxLength={4000} defaultValue={entry?.notes ?? ''} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <footer>
          <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Salvando…' : entry ? 'Salvar alterações' : title}</button>
        </footer>
      </form>
    </Modal>
  )
}
