import * as Dialog from '@radix-ui/react-dialog'
import * as Tabs from '@radix-ui/react-tabs'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  ReceiptText,
  Repeat2,
  Search,
  Undo2,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react'
import ExpenseModal from '@/components/finance/ExpenseModal'
import IncomeModal, { type IncomeEditor } from '@/components/finance/IncomeModal'
import RecurrencePanel, { type RecurrenceAction } from '@/components/finance/RecurrencePanel'
import { incomeCategories, incomeOrigins, type IncomeClient } from '@/components/finance/incomeLabels'
import StatementModal from '@/components/finance/StatementModal'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { toast } from 'sonner'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { today } from '@/types/crm'
import type {
  Expense,
  ExpenseCategory,
  ExpenseStatus,
  FinanceClientDetail,
  FinanceClientSummary,
  FinanceRecurrence,
  FinanceSummary,
  Receivable,
  ReceivableStatus,
} from '@/types'
import './FinancePage.css'
import './FinanceIncome.css'

const BASE = '/api/v1/finance'
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const compactCurrency = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' })
const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
const currentMonthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const RECEIVABLE_LABELS: Record<ReceivableStatus, string> = { open: 'A vencer', paid: 'Paga', overdue: 'Atrasada', cancelled: 'Cancelada' }
const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  subscriptions: 'Assinaturas',
  ads: 'Anúncios',
  tools: 'Ferramentas',
  taxes: 'Impostos e taxas',
  services: 'Serviços',
  infrastructure: 'Infraestrutura',
  other: 'Outros',
}
const CHARGE_FILTERS = [
  ['all', 'Todas'], ['open', 'A vencer'], ['overdue', 'Atrasadas'], ['paid', 'Pagas'], ['cancelled', 'Canceladas'],
] as const
const CASH_SERIES = [
  { key: 'received', label: 'Recebido' },
  { key: 'projected', label: 'Projetado' },
  { key: 'expenses', label: 'Gastos pagos' },
] as const


type Section = 'receivables' | 'recurrences' | 'clients' | 'expenses'
type ChargeFilter = ReceivableStatus | 'all'
type ChargeAction = 'receive' | 'edit' | 'reopen'
type IncomeConfirmation = { type: 'delete'; entry: Receivable } | { type: RecurrenceAction; entry: FinanceRecurrence }

const actionLabels = {
  delete: { title: 'Excluir entrada?', effect: 'A entrada será cancelada e sairá dos totais financeiros.', success: 'Entrada excluída.' },
  pause: { title: 'Pausar recorrência?', effect: 'As próximas cobranças pendentes sairão da previsão.', success: 'Recorrência pausada.' },
  resume: { title: 'Reativar recorrência?', effect: 'A geração será retomada para os vencimentos de hoje em diante.', success: 'Recorrência reativada.' },
  cancel: { title: 'Cancelar recorrência?', effect: 'A geração será encerrada e as próximas cobranças pendentes sairão da previsão.', success: 'Recorrência cancelada.' },
}
const pageSize = 50

function civilDate(value: string) {
  return new Date(value.slice(0, 10) + 'T00:00:00Z')
}

function formatDate(value: string | null | undefined) {
  return value ? dateFormat.format(civilDate(value)) : '—'
}

function useDebouncedSearch(value: string) {
  const [query, setQuery] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(value.trim()), 240)
    return () => window.clearTimeout(timer)
  }, [value])
  return query
}

function Status({ type, children }: { type: string; children: ReactNode }) {
  return <span className={'finance-status status-' + type}><i aria-hidden="true" />{children}</span>
}

function chargeKind(item: Receivable) {
  if (item.origin !== 'contract') return incomeOrigins[item.origin]
  return item.kind === 'monthly_fee' ? 'Mensalidade recorrente' : item.installmentNumber ? 'Parcela ' + item.installmentNumber : 'Parcela de implantação'
}

function FinanceSearch({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="finance-input-search">
    <Search size={17} aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)} />
  </label>
}

function ChargeFilters({ value, onChange }: { value: ChargeFilter; onChange: (value: ChargeFilter) => void }) {
  return <div className="finance-filter-chips" role="group" aria-label="Situação da cobrança">
    {CHARGE_FILTERS.map(([key, label]) => <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>)}
  </div>
}

function EmptyList({ title, message, children }: { title: string; message: string; children?: ReactNode }) {
  return <div className="finance-empty">
    <span><ReceiptText size={21} aria-hidden="true" /></span>
    <strong>{title}</strong>
    <p>{message}</p>
    {children}
  </div>
}

function FinancialSummary({ data, error, retry, onExpense, onIncome }: {
  data: FinanceSummary | null; error: string | null; retry: () => void; onExpense: () => void
  onIncome: (editor: IncomeEditor) => void
}) {
  const metrics = [
    { label: 'Recebido no mês', amount: data?.receivedMonth, icon: ArrowDownLeft, color: 'received' },
    { label: 'Gastos no mês', amount: data?.expensesMonth, icon: ArrowUpRight, color: 'expenses' },
    { label: 'Saldo do mês', amount: data?.balanceMonth, icon: Wallet, color: 'balance' },
    { label: 'MRR ativo', amount: data?.activeMrr, icon: Repeat2, color: 'mrr' },
  ]
  const month = data?.monthly.at(-1)?.month
  return <>
    {error && <ErrorState message={error} retry={retry} />}
    <header className="finance-hero">
      <div><h1>Financeiro</h1>{month && <p className="finance-month">{currentMonthFormat.format(civilDate(month))}</p>}</div>
      <div className="finance-income-actions finance-hero-actions">
        <button type="button" className="button button-primary" onClick={() => onIncome({ type: 'income' })}><Plus size={17} aria-hidden="true" /> Registrar entrada</button>
        <button type="button" className="button button-secondary" onClick={() => onIncome({ type: 'recurrences' })}>Nova recorrência</button>
        <button type="button" className="button button-secondary" onClick={onExpense}>Registrar gasto</button>
      </div>
      <section className="finance-indicators" aria-label="Resumo financeiro" aria-busy={!data && !error}>
        {metrics.map(({ label, amount, icon: Icon, color }) => <article className={'finance-indicator is-' + color} key={label}>
          <span className="finance-indicator-icon"><Icon size={20} aria-hidden="true" /></span>
          <div><p>{label}</p><strong>{amount !== undefined ? currency.format(amount) : '—'}</strong></div>
        </article>)}
      </section>
    </header>
  </>
}

function CashFlow({ data, loading }: { data: FinanceSummary | null; loading: boolean }) {
  const monthly = data?.monthly ?? []
  const series = monthly.some(item => item.expenses !== undefined) ? CASH_SERIES : CASH_SERIES.slice(0, 2)
  const maximum = Math.max(0, ...monthly.flatMap(item => series.map(({ key }) => item[key] ?? 0)))
  const scale = maximum > 0 ? 10 ** Math.floor(Math.log10(maximum)) : 1
  const ceiling = maximum > 0 ? Math.ceil(maximum / scale) * scale : 1
  return <section className="finance-card finance-cash">
    <div className="finance-card-heading"><h2>Fluxo de caixa</h2><span className="finance-period">Últimos 6 meses</span></div>
    <div className="finance-cash-legend" role="group" aria-label="Legenda">
      {series.map(({ key, label }) => <span key={key}><i className={'is-' + key} aria-hidden="true" />{label}</span>)}
    </div>
    {loading && <div className="finance-analytics-loading"><LoadingState /></div>}
    {!loading && !data && <div className="finance-analytics-loading">Resumo indisponível.</div>}
    {data && maximum === 0 && <div className="finance-analytics-loading">Nenhuma movimentação nos últimos 6 meses.</div>}
    {data && maximum > 0 && <div className="finance-chart">
      <div className="finance-axis" aria-hidden="true">
        {[1, 2 / 3, 1 / 3, 0].map(fraction => <span key={fraction}>{compactCurrency.format(ceiling * fraction)}</span>)}
      </div>
      <ul className="finance-chart-months" aria-label="Movimentações mensais em reais">
        {monthly.map(item => {
          const month = monthFormat.format(civilDate(item.month)).replace('.', '')
          const label = currentMonthFormat.format(civilDate(item.month))
          return <li key={item.month}>
            <div className="finance-chart-bars" aria-hidden="true">
              {series.map(({ key, label }) => <span
                key={key}
                className={'is-' + key}
                style={{ height: `${(item[key] ?? 0) / ceiling * 100}%` }}
                title={label + ' · ' + currency.format(item[key] ?? 0)}
              />)}
            </div>
            <span className="finance-chart-month" aria-hidden="true">{month}</span>
            <span className="finance-sr-only">{label}. {series.map(({ key, label }) => label + ' ' + currency.format(item[key] ?? 0)).join('. ')}.</span>
          </li>
        })}
      </ul>
    </div>}
  </section>
}

function ExpenseBreakdown({ data, loading, month }: { data: FinanceSummary | null; loading: boolean; month?: string }) {
  const categories = data?.expenseCategories
  return <section className="finance-card finance-breakdown">
    <div className="finance-card-heading"><h2>Gastos por categoria</h2>{month && <span className="finance-period">{currentMonthFormat.format(civilDate(month))}</span>}</div>
    {loading && <div className="finance-analytics-loading"><LoadingState /></div>}
    {!loading && !categories && <div className="finance-analytics-loading">Distribuição indisponível.</div>}
    {categories?.length === 0 && <div className="finance-analytics-loading">Nenhum gasto pago neste mês.</div>}
    {!!categories?.length && data && <ul className="finance-categories">
      {categories.map(({ category, amount }) => {
        const share = data.expensesMonth > 0 ? amount / data.expensesMonth : 0
        return <li key={category}>
          <div><strong>{EXPENSE_LABELS[category]}</strong><span>{currency.format(amount)}</span></div>
          <div className="finance-category-track" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></div>
        </li>
      })}
    </ul>}
  </section>
}

function ChargeTable({ items, onOpen, accessibleName }: { items: Receivable[]; onOpen: (value: Receivable) => void; accessibleName: string }) {
  return <div className="finance-table-scroll">
    <table className="finance-table finance-charge-table" aria-label={accessibleName}>
      <thead><tr><th scope="col">Cobrança</th><th scope="col">Cliente</th><th scope="col">Vencimento</th><th scope="col">Valor</th><th scope="col">Situação</th><th scope="col"><span className="finance-sr-only">Detalhe</span></th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}>
        <td><button className="finance-text-button" type="button" onClick={() => onOpen(item)}>{item.description || item.serviceName || 'Cobrança'}</button>
          <small>{[chargeKind(item), item.origin === 'contract' ? item.serviceName : item.category && incomeCategories[item.category]].filter(Boolean).join(' · ')}</small>
        </td>
        <td>{item.clientName || (item.clientId ? 'Cliente sem nome' : 'Sem cliente')}</td>
        <td>{formatDate(item.dueDate)}</td>
        <td className="finance-table-amount">{currency.format(item.amount)}</td>
        <td><Status type={item.status}>{RECEIVABLE_LABELS[item.status]}</Status></td>
        <td><button type="button" className="finance-row-action" onClick={() => onOpen(item)} aria-label={'Ver detalhes de ' + item.description}><ChevronRight size={17} aria-hidden="true" /></button></td>
      </tr>)}</tbody>
    </table>
  </div>
}

function ClientTable({ clients, onOpen }: { clients: FinanceClientSummary[]; onOpen: (id: string) => void }) {
  return <div className="finance-table-scroll"><table className="finance-table" aria-label="Clientes com recebimentos">
    <thead><tr><th scope="col">Cliente e serviço</th><th scope="col">Vencimento</th><th scope="col">Falta receber</th><th scope="col">Situação</th><th scope="col"><span className="finance-sr-only">Ficha</span></th></tr></thead>
    <tbody>{clients.map(client => <tr key={client.clientId}>
      <td><div className="finance-client-cell">
        <span className="finance-avatar" aria-hidden="true">{(client.clientName || '?').slice(0, 2).toUpperCase()}</span>
        <span><button className="finance-text-button" type="button" onClick={() => onOpen(client.clientId)}>{client.clientName || 'Cliente sem nome'}</button><small>{client.serviceNames || 'Sem serviço ativo'}</small></span>
      </div></td>
      <td>{formatDate(client.nextDueDate)}</td>
      <td className="finance-table-amount">{currency.format(client.remainingAmount)}</td>
      <td>{client.overdueAmount > 0 ? <Status type="overdue">Em atraso</Status> : client.remainingAmount > 0 ? <Status type="open">Em aberto</Status> : <Status type="paid">Em dia</Status>}</td>
      <td><button type="button" className="finance-row-action" onClick={() => onOpen(client.clientId)} aria-label={'Abrir ficha de ' + (client.clientName || 'cliente sem nome')}><ChevronRight size={17} aria-hidden="true" /></button></td>
    </tr>)}</tbody>
  </table></div>
}

function ExpenseTable({ expenses, savingId, onUpdate }: { expenses: Expense[]; savingId: string | null; onUpdate: (item: Expense, status: ExpenseStatus) => void }) {
  return <div className="finance-table-scroll"><table className="finance-table" aria-label="Gastos registrados">
    <thead><tr><th scope="col">Gasto</th><th scope="col">Categoria</th><th scope="col">Data</th><th scope="col">Valor</th><th scope="col">Situação</th><th scope="col">Ação</th></tr></thead>
    <tbody>{expenses.map(expense => <tr key={expense.id}>
      <td><strong>{expense.description}</strong>{expense.notes && <small>{expense.notes}</small>}</td>
      <td>{EXPENSE_LABELS[expense.category]}</td>
      <td>{formatDate(expense.expenseDate)}</td>
      <td className="finance-table-amount">{currency.format(expense.amount)}</td>
      <td><Status type={expense.status}>{expense.status === 'paid' ? 'Pago' : 'Planejado'}</Status></td>
      <td>{expense.status === 'paid'
        ? <button type="button" className="button button-quiet button-small" disabled={!!savingId} onClick={() => onUpdate(expense, 'planned')}><Undo2 size={14} aria-hidden="true" /> {savingId === expense.id ? 'Salvando…' : 'Reabrir'}</button>
        : <button type="button" className="button button-secondary button-small" disabled={!!savingId} onClick={() => onUpdate(expense, 'paid')}><Check size={14} aria-hidden="true" /> {savingId === expense.id ? 'Salvando…' : 'Marcar pago'}</button>}
      </td>
    </tr>)}</tbody>
  </table></div>
}

function FinanceDrawer({ title, children, onClose, onBack, busy }: {
  title: string
  children: ReactNode
  onClose: () => void
  onBack?: () => void
  busy: boolean
}) {
  const [opener] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null)
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="crm-modal-overlay finance-drawer-overlay" />
      <Dialog.Content
        className="finance-drawer"
        aria-describedby={undefined}
        onCloseAutoFocus={event => {
          if (opener?.isConnected) {
            event.preventDefault()
            opener.focus({ preventScroll: true })
          }
        }}
      >
        <header className="finance-drawer-header">
          <div>{onBack && <button type="button" className="finance-row-action" aria-label="Voltar para a ficha financeira" onClick={onBack} disabled={busy}><ArrowLeft size={18} aria-hidden="true" /></button>}<Dialog.Title>{title}</Dialog.Title></div>
          <Dialog.Close className="finance-row-action" aria-label="Fechar" disabled={busy}><X size={20} aria-hidden="true" /></Dialog.Close>
        </header>
        <div className="finance-drawer-body">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

function ClientRecord({ detail, onOpenCharge, onStatement, onOpenClient }: {
  detail: FinanceClientDetail
  onOpenCharge: (value: Receivable) => void
  onStatement: () => void
  onOpenClient?: (id: string) => void
}) {
  const [filter, setFilter] = useState<ChargeFilter>('all')
  const charges = detail.receivables.filter(item => filter === 'all' || item.status === filter)
  return <>
    <div className="finance-client-summary-heading">
      <span className="finance-avatar" aria-hidden="true">{(detail.clientName || '?').slice(0, 2).toUpperCase()}</span>
      <div><h3>{detail.clientName || 'Cliente sem nome'}</h3><p>{detail.serviceNames || 'Sem serviço ativo'}</p></div>
    </div>
    <div className="finance-contact">
      {detail.whatsapp && <span><MessageCircle size={15} aria-hidden="true" />{detail.whatsapp}</span>}
      {detail.email && <span><Mail size={15} aria-hidden="true" />{detail.email}</span>}
      {onOpenClient && <button type="button" className="button button-secondary button-small" onClick={() => onOpenClient(detail.clientId)}>Abrir cadastro <ArrowUpRight size={14} aria-hidden="true" /></button>}
    </div>
    <dl className="finance-client-balances">
      <div><dt>Falta receber</dt><dd>{currency.format(detail.remainingAmount)}</dd><small>{detail.nextDueDate ? 'Próximo vencimento em ' + formatDate(detail.nextDueDate) : 'Sem pendências'}</small></div>
      <div><dt>Recebido</dt><dd>{currency.format(detail.paidAmount)}</dd><small>de {currency.format(detail.totalAmount)} previstos</small></div>
      <div><dt>Em atraso</dt><dd>{currency.format(detail.overdueAmount)}</dd></div>
      <div><dt>MRR ativo</dt><dd>{currency.format(detail.activeMrr)}</dd></div>
    </dl>
    <div className="finance-record-heading">
      <h3>Cobranças do cliente</h3>
      <button type="button" className="button button-secondary button-small" onClick={onStatement}><FileText size={15} aria-hidden="true" /> Extrato / imprimir</button>
    </div>
    <ChargeFilters value={filter} onChange={setFilter} />
    {charges.length ? <ul className="finance-client-charges">
      {charges.map(item => <li key={item.id}>
        <button type="button" onClick={() => onOpenCharge(item)}>
          <span><strong>{item.description || item.serviceName || 'Cobrança'}</strong><small>{formatDate(item.dueDate)} · {chargeKind(item)}</small></span>
          <span><strong>{currency.format(item.amount)}</strong><Status type={item.status}>{RECEIVABLE_LABELS[item.status]}</Status></span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </li>)}
    </ul> : <EmptyList title="Nenhuma cobrança neste filtro" message="Selecione outra situação para consultar as cobranças do cliente." />}
  </>
}

function ChargeRecord({ charge, action, paidAt, saving, error, notice, onDate, onAction, onSave, onShowClient, onOpenClient, onEdit, onDelete }: {
  charge: Receivable
  action: ChargeAction | null
  paidAt: string
  saving: boolean
  error: string | null
  notice: string | null
  onDate: (value: string) => void
  onAction: (value: ChargeAction | null) => void
  onSave: (event: FormEvent<HTMLFormElement>) => void
  onShowClient: () => void
  onOpenClient?: (id: string, contractId?: string) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const actionHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (action) actionHeading.current?.focus() }, [action])
  const actionLabel = action === 'reopen' ? 'Reabrir cobrança' : action === 'edit' ? 'Salvar recebimento' : 'Confirmar pagamento'
  return <>
    <section className="finance-charge-document" aria-label="Dados da cobrança">
      <div className="finance-document-top"><span><ReceiptText size={20} aria-hidden="true" /></span><Status type={charge.status}>{RECEIVABLE_LABELS[charge.status]}</Status></div>
      <h3>{charge.description || charge.serviceName || 'Cobrança'}</h3>
      <strong className="finance-document-amount">{currency.format(charge.amount)}</strong>
      <dl>
        <div><dt>Cliente</dt><dd>{charge.clientName || (charge.clientId ? 'Cliente sem nome' : 'Sem cliente')}</dd></div>
        <div><dt>Vencimento</dt><dd>{formatDate(charge.dueDate)}</dd></div>
        {charge.origin === 'contract' && <div><dt>Serviço</dt><dd>{charge.serviceName || '—'}</dd></div>}
        {charge.category && <div><dt>Categoria</dt><dd>{incomeCategories[charge.category]}</dd></div>}
        <div><dt>Tipo</dt><dd>{chargeKind(charge)}</dd></div>
        {charge.paidAt && <div><dt>Recebido em</dt><dd>{formatDate(charge.paidAt)}</dd></div>}
      </dl>
      {charge.notes && <p className="finance-charge-notes">{charge.notes}</p>}
    </section>
    {notice && <p className="finance-notice" role="status"><Check size={17} aria-hidden="true" />{notice}</p>}
    {action ? <form className="finance-charge-form" onSubmit={onSave}>
      <h3 ref={actionHeading} tabIndex={-1}>{action === 'reopen' ? 'Reabrir cobrança?' : action === 'edit' ? 'Editar recebimento' : 'Registrar recebimento'}</h3>
      {action === 'reopen' ? <p>A cobrança voltará para as pendências.</p> : <label className="form-field"><span>Data do pagamento</span><input type="date" required max={today()} value={paidAt} onChange={event => onDate(event.target.value)} /></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="finance-drawer-actions">
        <button type="submit" className="button button-primary" disabled={saving || (action !== 'reopen' && !paidAt)}>{saving ? 'Salvando…' : actionLabel}</button>
        <button type="button" className="button button-secondary" disabled={saving} onClick={() => onAction(null)}>Cancelar</button>
      </div>
    </form> : <div className="finance-drawer-actions">
      {charge.status === 'paid' && <>
        <button type="button" className="button button-primary" onClick={() => onAction('edit')}><Pencil size={15} aria-hidden="true" /> Editar recebimento</button>
        <button type="button" className="button button-secondary" onClick={() => onAction('reopen')}><Undo2 size={15} aria-hidden="true" /> Reabrir</button>
      </>}
      {(charge.status === 'open' || charge.status === 'overdue') && <button type="button" className="button button-primary" onClick={() => onAction('receive')}><Check size={16} aria-hidden="true" /> Dar baixa</button>}
      {charge.origin === 'standalone' && charge.status !== 'cancelled' && <>
        <button type="button" className="button button-secondary" onClick={onEdit}>Editar entrada</button>
        <button type="button" className="button button-quiet" onClick={onDelete}>Excluir entrada</button>
      </>}
    </div>}
    {charge.clientId && <div className="finance-drawer-links">
      <button type="button" className="button button-quiet" onClick={onShowClient} disabled={saving}><UsersRound size={16} aria-hidden="true" /> Ver ficha financeira</button>
      {onOpenClient && charge.contractId && <button type="button" className="button button-quiet" onClick={() => onOpenClient(charge.clientId!, charge.contractId!)} disabled={saving}>Ver contrato <ArrowUpRight size={15} aria-hidden="true" /></button>}
    </div>}
  </>
}

export default function FinancePage({ focusId, onOpenClient }: {
  focusId?: string
  onOpenClient?: (id: string, contractId?: string) => void
}) {
  const [section, setSection] = useState<Section>(focusId ? 'clients' : 'receivables')
  const [chargeFilter, setChargeFilter] = useState<ChargeFilter>('all')
  const [chargeSearch, setChargeSearch] = useState('')
  const [incomeFilters, setIncomeFilters] = useState({ from: '', to: '', clientId: '', origin: '', category: '' })
  const [chargePage, setChargePage] = useState(1)
  const [clientSearch, setClientSearch] = useState('')
  const [expenseSearch, setExpenseSearch] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('all')
  const [expenseStatus, setExpenseStatus] = useState('all')
  const [expenseFrom, setExpenseFrom] = useState('')
  const [expenseTo, setExpenseTo] = useState('')
  const [clientId, setClientId] = useState<string | null>(focusId ?? null)
  const [charge, setCharge] = useState<Receivable | null>(null)
  const [action, setAction] = useState<ChargeAction | null>(null)
  const [paidAt, setPaidAt] = useState(today)
  const [savingCharge, setSavingCharge] = useState(false)
  const [savingExpense, setSavingExpense] = useState<string | null>(null)
  const [chargeError, setChargeError] = useState<string | null>(null)
  const [chargeNotice, setChargeNotice] = useState<string | null>(null)
  const [expenseError, setExpenseError] = useState<string | null>(null)
  const [expenseNotice, setExpenseNotice] = useState<string | null>(null)
  const [showExpenseModal, setShowExpenseModal] = useState(false)
  const [showStatement, setShowStatement] = useState(false)
  const [editor, setEditor] = useState<IncomeEditor | null>(null)
  const [confirmation, setConfirmation] = useState<IncomeConfirmation | null>(null)
  const [confirmationError, setConfirmationError] = useState<string | null>(null)
  const [savingConfirmation, setSavingConfirmation] = useState(false)
  const chargeQuery = useDebouncedSearch(chargeSearch)
  const clientQuery = useDebouncedSearch(clientSearch)
  const expenseQuery = useDebouncedSearch(expenseSearch)

  const summary = useRemote<FinanceSummary>(BASE + '/summary')
  const charges = useRemote<Receivable[]>(section === 'receivables' ? BASE + '/receivables?' + new URLSearchParams({
    ...incomeFilters, status: chargeFilter, search: chargeQuery, order: 'desc', page: String(chargePage),
  }) : null)
  const incomeClients = useRemote<IncomeClient[]>(editor || section === 'receivables' ? BASE + '/income-clients' : null)
  const clients = useRemote<FinanceClientSummary[]>(section === 'clients' ? BASE + '/clients?' + new URLSearchParams({ search: clientQuery }) : null)
  const expenses = useRemote<Expense[]>(section === 'expenses' ? BASE + '/expenses?' + new URLSearchParams({
    category: expenseCategory, status: expenseStatus, search: expenseQuery, from: expenseFrom, to: expenseTo,
  }) : null)
  const detail = useRemote<FinanceClientDetail>(clientId ? BASE + '/clients/' + clientId : null)

  const expensesTotal = expenses.data?.reduce((sum, expense) => sum + expense.amount, 0) ?? 0

  function filterIncome(name: keyof typeof incomeFilters, value: string) {
    setIncomeFilters(previous => ({ ...previous, [name]: value }))
    setChargePage(1)
  }

  function askIncomeAction(next: IncomeConfirmation) {
    setConfirmationError(null)
    setConfirmation(next)
  }

  async function confirmIncomeAction() {
    if (!confirmation || savingConfirmation) return
    setSavingConfirmation(true)
    setConfirmationError(null)
    const { type, entry } = confirmation
    try {
      if (type === 'delete') {
        await api.delete(BASE + '/income/' + entry.id)
        chooseCharge(null)
      } else await api.patch(BASE + '/recurrences/' + entry.id, { action: type })
      toast.success(actionLabels[type].success)
      setConfirmation(null)
    } catch (error) {
      setConfirmationError(error instanceof Error ? error.message : 'Não foi possível concluir a operação.')
    } finally { setSavingConfirmation(false) }
  }

  function chooseCharge(item: Receivable | null) {
    setCharge(item)
    setAction(null)
    setChargeError(null)
    setChargeNotice(null)
  }

  function chooseAction(nextAction: ChargeAction | null) {
    setAction(nextAction)
    setChargeError(null)
    setChargeNotice(null)
    if (nextAction === 'receive') setPaidAt(today())
    if (nextAction === 'edit') setPaidAt(charge?.paidAt?.slice(0, 10) || today())
  }

  async function saveCharge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!charge || !action || savingCharge || (action !== 'reopen' && !paidAt)) return
    setSavingCharge(true)
    setChargeError(null)
    try {
      const updated = await api.patch<Receivable>(BASE + '/receivables/' + charge.id, action === 'reopen' ? { status: 'open' } : { status: 'paid', paidAt })
      setCharge(updated)
      setAction(null)
      setChargeNotice(action === 'reopen' ? 'Cobrança reaberta.' : action === 'edit' ? 'Recebimento atualizado.' : 'Recebimento registrado.')
    } catch (error) {
      setChargeError(error instanceof Error ? error.message : 'Não foi possível atualizar a cobrança.')
    } finally {
      setSavingCharge(false)
    }
  }

  async function updateExpense(expense: Expense, status: ExpenseStatus) {
    if (savingExpense) return
    setSavingExpense(expense.id)
    setExpenseError(null)
    setExpenseNotice(null)
    try {
      await api.patch(BASE + '/expenses/' + expense.id, { status, paidAt: today() })
      setExpenseNotice(status === 'paid' ? 'Gasto marcado como pago.' : 'Gasto reaberto.')
    } catch (error) {
      setExpenseError(error instanceof Error ? error.message : 'Não foi possível atualizar o gasto.')
    } finally {
      setSavingExpense(null)
    }
  }

  function closeDrawer() {
    setClientId(null)
    chooseCharge(null)
  }

  return <div className="module-page finance-hub">
    <FinancialSummary data={summary.data} error={summary.error} retry={summary.reload}
      onExpense={() => setShowExpenseModal(true)} onIncome={setEditor} />

    <div className="finance-workbench">
      <div className="finance-analytics">
        <CashFlow data={summary.data} loading={summary.loading && !summary.data} />
        <ExpenseBreakdown data={summary.data} loading={summary.loading && !summary.data} month={summary.data?.monthly.at(-1)?.month} />
      </div>
      <Tabs.Root className="finance-card finance-operations" value={section} onValueChange={value => setSection(value as Section)}>
      <Tabs.List className="finance-operations-tabs" aria-label="Áreas do financeiro">
        <Tabs.Trigger value="receivables"><ReceiptText size={17} aria-hidden="true" /> Entradas</Tabs.Trigger>
        <Tabs.Trigger value="recurrences"><Repeat2 size={17} aria-hidden="true" /> Recorrências</Tabs.Trigger>
        <Tabs.Trigger value="clients"><UsersRound size={17} aria-hidden="true" /> Clientes</Tabs.Trigger>
        <Tabs.Trigger value="expenses"><Wallet size={17} aria-hidden="true" /> Gastos</Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="receivables">
        <div className="finance-hub-toolbar">
          <ChargeFilters value={chargeFilter} onChange={value => { setChargeFilter(value); setChargePage(1) }} />
          <FinanceSearch label="Pesquisar cobranças" value={chargeSearch} onChange={value => { setChargeSearch(value); setChargePage(1) }} />
        </div>
        <div className="finance-hub-toolbar finance-income-filters">
          <label><span>Vencimento inicial</span><input type="date" value={incomeFilters.from} max={incomeFilters.to || undefined} onChange={event => filterIncome('from', event.target.value)} /></label>
          <label><span>Vencimento final</span><input type="date" value={incomeFilters.to} min={incomeFilters.from || undefined} onChange={event => filterIncome('to', event.target.value)} /></label>
          <label><span>Cliente</span><select value={incomeFilters.clientId} onChange={event => filterIncome('clientId', event.target.value)}>
            <option value="">Todos</option><option value="none">Sem cliente</option>
            {incomeClients.data?.map(client => <option key={client.id} value={client.id}>{client.name ?? 'Cliente sem nome'}</option>)}
          </select></label>
          <label><span>Origem</span><select value={incomeFilters.origin} onChange={event => filterIncome('origin', event.target.value)}>
            <option value="">Todas</option>
            {Object.entries(incomeOrigins).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label><span>Categoria</span><select value={incomeFilters.category} onChange={event => filterIncome('category', event.target.value)}>
            <option value="">Todas</option>
            {Object.entries(incomeCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        {incomeClients.error && <ErrorState message={incomeClients.error} retry={incomeClients.reload} />}
        <div className="finance-list-caption">
          {summary.data && <div><span>A vencer <strong>{currency.format(summary.data.openAmount)}</strong></span><span>Em atraso <strong>{currency.format(summary.data.overdueAmount)}</strong></span></div>}
        </div>
        {charges.error && <ErrorState message={charges.error} retry={charges.reload} />}
        {charges.loading && !charges.data && <LoadingState />}
        {!!charges.data?.length && <ChargeTable items={charges.data.slice(0, pageSize)} onOpen={chooseCharge} accessibleName="Cobranças do negócio" />}
        {charges.data?.length === 0 && <EmptyList title="Nenhuma entrada encontrada" message="Ajuste a pesquisa ou selecione outros filtros." />}
        {charges.data && (chargePage > 1 || charges.data.length > pageSize) && <div className="finance-income-actions finance-income-pagination">
          <button type="button" className="button button-secondary button-small" disabled={chargePage === 1 || charges.loading} onClick={() => setChargePage(chargePage - 1)}>Anterior</button>
          <span aria-live="polite">Página {chargePage}</span>
          <button type="button" className="button button-secondary button-small" disabled={charges.data.length <= pageSize || charges.loading} onClick={() => setChargePage(chargePage + 1)}>Próxima</button>
        </div>}
      </Tabs.Content>

      <Tabs.Content value="recurrences">
        <RecurrencePanel onEdit={entry => setEditor({ type: 'recurrences', entry })}
          onAction={(type, entry) => askIncomeAction({ type, entry })} />
      </Tabs.Content>

      <Tabs.Content value="clients">
        <div className="finance-hub-toolbar">
          <strong>Clientes com recebimentos</strong>
          <FinanceSearch label="Pesquisar clientes" value={clientSearch} onChange={setClientSearch} />
        </div>
        {clients.error && <ErrorState message={clients.error} retry={clients.reload} />}
        {clients.loading && !clients.data && <LoadingState />}
        {!!clients.data?.length && <ClientTable clients={clients.data} onOpen={setClientId} />}
        {clients.data?.length === 0 && <EmptyList title="Nenhum cliente encontrado" message={clientQuery ? 'Tente outro nome, contato ou serviço.' : 'Clientes com contratos ou entradas vinculadas aparecem aqui.'} />}
      </Tabs.Content>

      <Tabs.Content value="expenses">
        <div className="finance-hub-toolbar">
          <div className="finance-expense-filters">
            <label><span>Categoria</span><select value={expenseCategory} onChange={event => setExpenseCategory(event.target.value)}>
              <option value="all">Todas</option>
              {Object.entries(EXPENSE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label><span>Situação</span><select value={expenseStatus} onChange={event => setExpenseStatus(event.target.value)}>
              <option value="all">Todas</option><option value="paid">Pagos</option><option value="planned">Planejados</option>
            </select></label>
            <label><span>Data inicial</span><input type="date" value={expenseFrom} max={expenseTo || undefined} onChange={event => setExpenseFrom(event.target.value)} /></label>
            <label><span>Data final</span><input type="date" value={expenseTo} min={expenseFrom || undefined} onChange={event => setExpenseTo(event.target.value)} /></label>
          </div>
          <FinanceSearch label="Pesquisar gastos" value={expenseSearch} onChange={setExpenseSearch} />
        </div>
        {expenses.data && <div className="finance-list-caption"><span>{currency.format(expensesTotal)} no filtro atual</span></div>}
        {expenseError && <p className="finance-notice is-error" role="alert">{expenseError}</p>}
        {expenseNotice && <p className="finance-notice" role="status"><Check size={17} aria-hidden="true" />{expenseNotice}</p>}
        {expenses.error && <ErrorState message={expenses.error} retry={expenses.reload} />}
        {expenses.loading && !expenses.data && <LoadingState />}
        {!!expenses.data?.length && <ExpenseTable expenses={expenses.data} savingId={savingExpense} onUpdate={updateExpense} />}
        {expenses.data?.length === 0 && <EmptyList title="Nenhum gasto encontrado" message={expenseSearch || expenseCategory !== 'all' || expenseStatus !== 'all' ? 'Ajuste a pesquisa ou selecione outro filtro.' : 'Registre as saídas do negócio para acompanhar o saldo.'}/>}
      </Tabs.Content>
      </Tabs.Root>
    </div>

    {!editor && !confirmation && (charge || clientId) && <FinanceDrawer title={charge ? 'Detalhe da cobrança' : 'Ficha financeira'} onClose={closeDrawer} onBack={charge && clientId ? () => chooseCharge(null) : undefined} busy={savingCharge}>
      {charge ? <ChargeRecord charge={charge} action={action} paidAt={paidAt} saving={savingCharge} error={chargeError} notice={chargeNotice} onDate={setPaidAt} onAction={chooseAction} onSave={saveCharge} onOpenClient={onOpenClient}
        onEdit={() => setEditor({ type: 'income', entry: charge })}
        onDelete={() => askIncomeAction({ type: 'delete', entry: charge })}
        onShowClient={() => {
        setClientId(charge.clientId)
        chooseCharge(null)
      }} /> : <>
        {detail.error && <ErrorState message={detail.error} retry={detail.reload} />}
        {detail.loading && !detail.data && <LoadingState />}
        {detail.data && <ClientRecord key={detail.data.clientId} detail={detail.data} onOpenCharge={chooseCharge} onOpenClient={onOpenClient} onStatement={() => setShowStatement(true)} />}
      </>}
    </FinanceDrawer>}

    {editor && <IncomeModal editor={editor} clients={incomeClients.data}
      clientError={incomeClients.error} onRetryClients={incomeClients.reload}
      onClose={() => setEditor(null)} onSaved={() => {
        if (editor.type === 'income') { chooseCharge(null); setChargePage(1) }
        setSection(editor.type === 'income' ? 'receivables' : 'recurrences')
        toast.success(editor.type === 'income' ? 'Entrada salva.' : 'Recorrência salva.')
        setEditor(null)
      }} />}
    {confirmation && <Modal title={actionLabels[confirmation.type].title} description={confirmation.entry.description}
      onClose={() => { if (!savingConfirmation) setConfirmation(null) }}>
      <p>{actionLabels[confirmation.type].effect}</p>
      {confirmationError && <p className="form-error" role="alert">{confirmationError}</p>}
      <div className="modal-actions">
        <button type="button" className="button button-secondary" disabled={savingConfirmation} onClick={() => setConfirmation(null)}>Voltar</button>
        <button type="button" className="button button-primary" disabled={savingConfirmation} onClick={() => void confirmIncomeAction()}>{savingConfirmation ? 'Salvando…' : 'Confirmar'}</button>
      </div>
    </Modal>}
    {showStatement && detail.data && <StatementModal detail={detail.data} onClose={() => setShowStatement(false)} />}
    {showExpenseModal && <ExpenseModal onClose={() => setShowExpenseModal(false)} onSaved={() => {
      setShowExpenseModal(false)
      setExpenseError(null)
      setExpenseNotice('Gasto registrado.')
      setSection('expenses')
    }} />}
  </div>
}
