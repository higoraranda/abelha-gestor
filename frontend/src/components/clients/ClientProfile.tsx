import { useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react'
import {
  ArrowUpRight, BriefcaseBusiness, CalendarClock, CalendarDays, ChevronDown, CircleDollarSign,
  ClipboardList, Copy, FileText, Mail, MessageCircle, NotebookPen, Pencil, Plus, ReceiptText, Trash2, UserRound,
} from 'lucide-react'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { commercialMoney, commercialPath, commercialStatusLabels, type CommercialProposal } from '@/lib/commercial'
import { APP_TIME_ZONE, localDateTimeToIso } from '@/lib/time'
import type { ClientContract, ClientDetail, ContractStatus, PaymentMethod, ReceivableStatus, Reminder } from '@/types'
import { civilDate, money } from '@/types/crm'
import ClientRelationship from './ClientRelationship'
import ContractModal from './ContractModal'
import EditClientModal from './EditClientModal'

interface Props {
  client: ClientDetail
  focusContractId?: string
  titleRef: Ref<HTMLHeadingElement>
  favoriteAction: ReactNode
  onDeleted: () => void
  onOpenTasks?: (contractId: string) => void
  onOpenPipeline?: (clientId: string) => void
  onOpenProposals?: (clientId: string) => void
  onOpenProposal?: (id: string) => void
  onOpenCommercialProject?: (id: string) => void
  onOpenFinance?: (clientId: string) => void
  onQuote?: (clientId: string) => void
  onOpenAgenda?: (reminderId: string) => void
  canUseRelationships?: boolean
}

const PAYMENT: Record<PaymentMethod, string> = {
  cash: 'À vista com 5% de desconto',
  two_installments: '2x · início e entrega',
  three_installments: '3x · início, entrega e primeira mensalidade',
}
const CONTRACT_STATUS: Record<ContractStatus, string> = { active: 'Ativo', completed: 'Concluído', cancelled: 'Cancelado' }
const RECEIVABLE_STATUS: Record<ReceivableStatus, string> = { open: 'Em aberto', paid: 'Paga', overdue: 'Em atraso', cancelled: 'Cancelada' }
const joinedDate = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIME_ZONE, dateStyle: 'short' })
const timestamp = new Intl.DateTimeFormat('pt-BR', { timeZone: APP_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' })

export default function ClientProfile({
  client, focusContractId, titleRef, favoriteAction, onDeleted, onOpenPipeline, onOpenTasks, onOpenProposals, onOpenFinance,
  onQuote, onOpenAgenda, onOpenProposal, onOpenCommercialProject, canUseRelationships = true,
}: Props) {
  const [overviewContract, setOverviewContract] = useState<string>()
  const selectedContract = client.contracts.find(item => item.id === (overviewContract ?? focusContractId))
  const [tab, setTab] = useState(selectedContract ? 'contracts' : 'overview')
  const [editing, setEditing] = useState(false)
  const [contract, setContract] = useState<ClientContract | 'new' | null>(null)
  const [confirmation, setConfirmation] = useState<{ kind: 'delete' | 'cancel'; id: string; label: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const confirming = useRef(false)
  const profileTabs = useRef<HTMLDivElement>(null)
  const name = client.name?.trim() || 'Contato sem nome'
  const activeContracts = client.contracts.filter(item => item.status === 'active')
  const receivables = client.contracts.flatMap(item => item.receivables)
  const outstanding = receivables.filter(item => item.status === 'open' || item.status === 'overdue')
  const totalOutstanding = outstanding.reduce((sum, item) => sum + item.amount, 0)
  const monthlyFee = activeContracts.reduce((sum, item) => sum + item.monthlyFee, 0)
  const hasShortcuts = Boolean(onQuote || onOpenProposals || onOpenPipeline || onOpenFinance)
  const recentContracts = [...client.contracts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3)

  function openFromOverview(section: 'contracts' | 'commercial', contractId?: string) {
    if (section === 'contracts') setOverviewContract(contractId)
    setTab(section)
    profileTabs.current?.querySelector<HTMLElement>('[data-profile-section="' + section + '"]')?.focus()
  }

  async function confirm() {
    if (!confirmation || confirming.current) return
    confirming.current = true
    setBusy(true)
    setError('')
    try {
      if (confirmation.kind === 'delete') {
        await api.delete('/api/v1/clients/' + encodeURIComponent(confirmation.id))
        onDeleted()
      } else {
        await api.patch('/api/v1/contracts/' + encodeURIComponent(confirmation.id), { status: 'cancelled' })
        setConfirmation(null)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível concluir a operação.')
    } finally {
      confirming.current = false
      setBusy(false)
    }
  }

  function requestConfirmation(kind: 'delete' | 'cancel', id: string, label: string) {
    setError('')
    setConfirmation({ kind, id, label })
  }

  async function copyWhatsApp() {
    if (!client.whatsapp) return
    try {
      await navigator.clipboard.writeText(client.whatsapp)
      setCopied('Número copiado.')
    } catch {
      setCopied('Não foi possível copiar. Selecione o número no cadastro.')
    }
  }

  return <>
    <header className="clients-profile-hero">
      <div className="clients-profile-identity">
        <span className="clients-avatar clients-avatar--profile" aria-hidden="true">{name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>
        <div>
          <h1 ref={titleRef} tabIndex={-1}>{name}</h1>
          <p>Na carteira desde <time dateTime={client.createdAt}>{joinedDate.format(new Date(client.createdAt))}</time></p>
        </div>
      </div>
      <div className="clients-actions">
        {favoriteAction}
        <button type="button" className="button button-secondary" onClick={() => setEditing(true)}><Pencil size={16} /> Editar cadastro</button>
        <button type="button" className="button button-primary" onClick={() => setContract('new')}><Plus size={18} /> Novo contrato</button>
      </div>
      <dl className="clients-profile-totals">
        <div><dt><FileText size={16} /> Contratos ativos</dt><dd>{activeContracts.length}</dd></div>
        <div><dt><CircleDollarSign size={16} /> Mensalidade ativa</dt><dd>{money(monthlyFee)}</dd></div>
        <div><dt><ReceiptText size={16} /> Saldo a receber</dt><dd>{money(totalOutstanding)}</dd></div>
      </dl>
    </header>
    <Tabs className="clients-profile-tabs" value={tab} onValueChange={setTab}>
      <TabsList ref={profileTabs} aria-label="Seções do perfil" className="clients-tab-list">
        <TabsTrigger value="overview"><UserRound size={16} /> Visão geral</TabsTrigger>
        {canUseRelationships && <TabsTrigger value="relationship"><NotebookPen size={16} /> Relacionamento</TabsTrigger>}
        {onOpenAgenda && <TabsTrigger value="appointments"><CalendarDays size={16} /> Compromissos</TabsTrigger>}
        <TabsTrigger value="contracts" data-profile-section="contracts"><FileText size={16} /> Contratos</TabsTrigger>
        {onOpenProposal && <TabsTrigger value="commercial" data-profile-section="commercial"><BriefcaseBusiness size={16} /> Propostas e projetos</TabsTrigger>}
      </TabsList>
      <TabsContent value="overview" className="clients-tab-content">
        <div className="clients-overview clients-overview--activity">
          <div className="clients-overview-main">
            {onOpenProposal && <ClientCommercialHistory clientId={client.id} onOpen={onOpenProposal}
              onProject={onOpenCommercialProject} onBrowse={() => openFromOverview('commercial')} />}
            <section className="clients-surface clients-section">
              <header className="clients-section-heading">
                <h2><FileText size={18} aria-hidden="true"/> Contratos do cliente</h2>
                {!!recentContracts.length && <button type="button" className="text-button" onClick={() => openFromOverview('contracts')}>
                  Ver contratos <ArrowUpRight size={15} aria-hidden="true"/>
                </button>}
              </header>
              {recentContracts.length ? <ul className="clients-activity-list">
                {recentContracts.map(item => <li key={item.id} data-contract-status={item.status}>
                  <span className="clients-activity-status">{CONTRACT_STATUS[item.status]}</span>
                  <button type="button" className="text-button" onClick={() => openFromOverview('contracts', item.id)}>{item.serviceName}</button>
                  <strong>{money(item.finalAmount)}</strong>
                  <span className="clients-muted">Vigência até {civilDate(item.contractEndDate)}</span>
                </li>)}
              </ul> : <p className="clients-muted clients-activity-empty">Nenhum contrato cadastrado para este cliente.</p>}
            </section>
          </div>
          <aside className="clients-overview-sidebar" aria-label="Informações e atalhos do cliente">
            <section className="clients-surface clients-section">
              <h2>Dados de contato</h2>
              <dl className="clients-contact">
                <div>
                  <dt><Mail size={17} aria-hidden="true" /> E-mail</dt>
                  <dd>{client.email ? <a href={'mailto:' + encodeURIComponent(client.email).replace('%40', '@')}>{client.email}</a> : 'Não informado'}</dd>
                </div>
                <div>
                  <dt><MessageCircle size={17} aria-hidden="true" /> WhatsApp</dt>
                  <dd>{client.whatsapp || 'Não informado'}{client.whatsapp && <button type="button" className="clients-contact-copy" title="Copiar número de WhatsApp"
                    aria-label="Copiar número de WhatsApp" onClick={() => void copyWhatsApp()}><Copy size={15} /></button>}</dd>
                </div>
                <div className="clients-notes-field">
                  <dt><NotebookPen size={17} aria-hidden="true" /> Observações do cadastro</dt>
                  <dd>{client.notes || 'Sem observações.'}</dd>
                </div>
              </dl>
              {copied && <p role="status" className="clients-feedback">{copied}</p>}
              <button type="button" className="button button-danger-ghost clients-fit" onClick={() => requestConfirmation('delete', client.id, name)}><Trash2 size={16} /> Excluir cliente</button>
            </section>
            {hasShortcuts && <section className="clients-surface clients-section">
              <h2>Atalhos comerciais</h2>
              <div className="clients-shortcuts">
                {onQuote && <button type="button" onClick={() => onQuote(client.id)}><CircleDollarSign size={18} /> Criar orçamento <ArrowUpRight size={16} /></button>}
                {onOpenProposals && <button type="button" onClick={() => onOpenProposals(client.id)}><FileText size={18} /> Ver propostas <ArrowUpRight size={16} /></button>}
                {onOpenPipeline && <button type="button" onClick={() => onOpenPipeline(client.id)}><BriefcaseBusiness size={18} /> Ver oportunidades <ArrowUpRight size={16} /></button>}
                {onOpenFinance && <button type="button" onClick={() => onOpenFinance(client.id)}><ReceiptText size={18} /> Abrir financeiro <ArrowUpRight size={16} /></button>}
              </div>
            </section>}
          </aside>
        </div>
      </TabsContent>
      {canUseRelationships && <TabsContent value="relationship" className="clients-tab-content" forceMount>
        <ClientRelationship clientId={client.id} onOpenAgenda={onOpenAgenda} />
      </TabsContent>}
      {onOpenAgenda && <TabsContent value="appointments" className="clients-tab-content">
        <ClientAppointments clientId={client.id} onOpenAgenda={onOpenAgenda} />
      </TabsContent>}
      {onOpenProposal && <TabsContent value="commercial" className="clients-tab-content">
        <ClientCommercialHistory clientId={client.id} onOpen={onOpenProposal} onProject={onOpenCommercialProject} />
      </TabsContent>}
      <TabsContent value="contracts" className="clients-tab-content">
        <div className="clients-contract-list">
          {!client.contracts.length ? <div className="clients-surface">
            <EmptyState title="Este cliente ainda não tem contratos" text="Adicione um contrato para acompanhar vigência, valores e cobranças.">
              <button type="button" className="button button-secondary" onClick={() => setContract('new')}>Adicionar contrato</button>
            </EmptyState>
          </div> : [...client.contracts].sort((a, b) => Number(b.id === selectedContract?.id) - Number(a.id === selectedContract?.id)).map(item => <article key={item.id} className="clients-surface clients-section">
            <header className="clients-section-heading">
              <div>
                <h2>{item.serviceName}</h2>
                {item.serviceDescription && <p className="clients-muted clients-multiline">{item.serviceDescription}</p>}
              </div>
              <span className={'status-pill status-' + (item.status === 'active' ? 'paid' : 'neutral')}>{CONTRACT_STATUS[item.status]}</span>
            </header>
            <dl className="clients-contract-facts">
              <div><dt>Valor do serviço</dt><dd>{money(item.finalAmount)}{item.discountPercent > 0 && <small>{item.discountPercent}% de desconto</small>}</dd></div>
              <div><dt>Mensalidade</dt><dd>{money(item.monthlyFee)}</dd></div>
              <div><dt>Pagamento</dt><dd>{PAYMENT[item.paymentMethod]}</dd></div>
              <div><dt>Vigência</dt><dd>{civilDate(item.developmentStartDate)} a {civilDate(item.contractEndDate)}</dd></div>
            </dl>
            {item.notes && <p className="clients-multiline"><strong>Observações do contrato</strong><br />{item.notes}</p>}
            <div className="clients-actions">
              {item.status !== 'cancelled' && <>
                <button type="button" className="button button-secondary button-small" onClick={() => setContract(item)}><Pencil size={15} /> Editar contrato</button>
                <button type="button" className="button button-danger-ghost button-small" onClick={() => requestConfirmation('cancel', item.id, item.serviceName)}>Cancelar contrato</button>
              </>}
              {onOpenTasks && <button type="button" className="button button-secondary button-small" onClick={() => onOpenTasks(item.id)}><ClipboardList size={15} /> Ver tarefas da entrega</button>}
            </div>
            <details className="clients-receivables">
              <summary><span>Cobranças <small>{item.receivables.length}</small></span><ChevronDown size={17} aria-hidden="true" /></summary>
              {item.receivables.length ? <div className="clients-table-scroll" tabIndex={0} role="region" aria-label={'Cobranças de ' + item.serviceName}>
                <table>
                  <thead><tr><th scope="col">Cobrança</th><th scope="col">Vencimento</th><th scope="col">Valor</th><th scope="col">Situação</th></tr></thead>
                  <tbody>{item.receivables.map(row => <tr key={row.id}><th scope="row">{row.description}</th>
                    <td>{civilDate(row.dueDate)}</td><td>{money(row.amount)}</td>
                    <td><span className={'status-pill status-' + row.status}>{RECEIVABLE_STATUS[row.status]}</span></td>
                  </tr>)}</tbody>
                </table>
              </div> : <p className="clients-muted">Nenhuma cobrança neste contrato.</p>}
            </details>
          </article>)}
        </div>
      </TabsContent>
    </Tabs>
    {editing && <EditClientModal client={client} onClose={() => setEditing(false)} />}
    {contract && <ContractModal clientId={client.id} contract={contract === 'new' ? null : contract}
      onClose={() => setContract(null)} onSaved={() => setTab('contracts')} />}
    {confirmation && <Modal title={confirmation.kind === 'delete' ? 'Excluir cliente?' : 'Cancelar contrato?'}
      description={confirmation.kind === 'delete'
        ? 'A exclusão remove o cadastro e seus contratos e cobranças. As conversas ficam sem vínculo com o contato.'
        : 'As cobranças em aberto serão canceladas e o histórico será preservado.'}
      onClose={() => { if (!confirming.current) setConfirmation(null) }}>
      <div className="crm-form">
        <p>{confirmation.label}</p>
        {error && <p role="alert" className="form-error">{error}</p>}
        <footer>
          <button type="button" autoFocus className="button button-secondary" disabled={busy} onClick={() => setConfirmation(null)}>Voltar</button>
          <button type="button" className="button button-primary" disabled={busy} onClick={() => void confirm()}>
            {busy ? 'Aguarde…' : confirmation.kind === 'delete' ? 'Confirmar exclusão' : 'Confirmar cancelamento'}
          </button>
        </footer>
      </div>
    </Modal>}
  </>
}

function ClientAppointments({ clientId, onOpenAgenda }: { clientId: string; onOpenAgenda: (id: string) => void }) {
  const query = new URLSearchParams({ linked_type: 'client', linked_id: clientId })
  const appointments = useRemote<Reminder[]>('/api/v1/reminders?' + query)
  const [creating, setCreating] = useState(false)

  return <section className="clients-surface clients-section">
    <header className="clients-section-heading">
      <h2><CalendarClock size={18} /> Compromissos do cliente</h2>
      <button type="button" className="button button-secondary" onClick={() => setCreating(true)}><Plus size={16} /> Novo compromisso</button>
    </header>
    {appointments.error ? <ErrorState message={appointments.error} retry={appointments.reload} /> :
      appointments.loading && !appointments.data ? <LoadingState /> :
      !appointments.data?.length ? <EmptyState title="Nenhum compromisso vinculado" text="Agende uma conversa, uma entrega ou um retorno para este cliente." /> :
      <ul className="clients-appointment-list">{[...appointments.data].sort((a, b) => Number(a.completed) - Number(b.completed)).map(item =>
        <li key={item.id}>
          <div>
            <strong>{item.title}</strong>
            <time dateTime={item.dueAt}>{timestamp.format(new Date(item.dueAt))}</time>
            {item.description && <p className="clients-muted clients-multiline">{item.description}</p>}
          </div>
          <div className="clients-actions">
            <span className={'status-pill status-' + (item.completed ? 'paid' : 'neutral')}>{item.completed ? 'Concluído' : 'Pendente'}</span>
            <button type="button" className="button button-secondary button-small" onClick={() => onOpenAgenda(item.id)}>Abrir na agenda <ArrowUpRight size={15} /></button>
          </div>
        </li>
      )}</ul>}
    {creating && <NewClientAppointment clientId={clientId} onClose={() => setCreating(false)} />}
  </section>
}

function NewClientAppointment({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') || '').trim()
    if (!title) { setError('Informe o título do compromisso.'); return }
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await api.post('/api/v1/reminders', {
        title,
        description: String(form.get('description') || '').trim() || null,
        due_at: localDateTimeToIso(String(form.get('due_at') || '')),
        linked_type: 'client',
        linked_id: clientId,
      })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível agendar.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return <Modal title="Novo compromisso" description="O compromisso será vinculado a este cliente e aparecerá na sua agenda."
    onClose={() => { if (!submitting.current) onClose() }}>
    <form className="crm-form" onSubmit={create}>
      <label>Título<input autoFocus required maxLength={240} name="title" /></label>
      <label>Data e horário de Brasília<input type="datetime-local" required name="due_at" /></label>
      <label>Observações<textarea rows={3} maxLength={10000} name="description" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer>
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Agendando…' : 'Agendar compromisso'}</button>
      </footer>
    </form>
  </Modal>
}
function ClientCommercialHistory({ clientId, onOpen, onProject, onBrowse }: {
  clientId: string; onOpen: (id: string) => void; onProject?: (id: string) => void; onBrowse?: () => void
}) {
  const [archived, setArchived] = useState(false)
  const params = new URLSearchParams({ clientId, ...(archived ? { archived: 'true' } : {}) })
  const proposals = useRemote<CommercialProposal[]>(commercialPath + '/proposals?' + params)
  const items = onBrowse ? proposals.data?.slice(0, 3) : proposals.data
  return <section className="clients-surface clients-section">
    <header className="clients-section-heading">
      <h2>Histórico comercial</h2>
      {onBrowse ? <button type="button" className="text-button" onClick={onBrowse}>Ver histórico <ArrowUpRight size={15} aria-hidden="true"/></button> :
      <div className="crm-tabs" role="group" aria-label="Arquivo do cliente">
        <button type="button" aria-pressed={!archived} onClick={() => setArchived(false)}>Ativas</button>
        <button type="button" aria-pressed={archived} onClick={() => setArchived(true)}>Arquivadas</button>
      </div>}
    </header>
    {proposals.error ? <ErrorState message={proposals.error} retry={proposals.reload} />
      : proposals.loading ? <LoadingState />
        : items?.length ? <ul className={onBrowse ? 'clients-activity-list' : 'clients-history-list'}>
          {items.map(proposal => onBrowse ? <li key={proposal.id} data-proposal-status={proposal.status}>
            <span className="clients-activity-status">{commercialStatusLabels[proposal.status]}</span>
            <button type="button" className="text-button" onClick={() => onOpen(proposal.id)}>{proposal.title}</button>
            <strong>{commercialMoney(proposal.quote.oneTimeCents)}</strong>
            {onProject && proposal.project_id && <button type="button" className="text-button clients-activity-project" onClick={() => onProject(proposal.project_id!)}>Abrir projeto <ArrowUpRight size={14} aria-hidden="true"/></button>}
          </li> : <li key={proposal.id}>
            <div>
              <button type="button" className="text-button" onClick={() => onOpen(proposal.id)}>{proposal.title}</button>
              <p>{commercialStatusLabels[proposal.status]} · {commercialMoney(proposal.quote.oneTimeCents)}</p>
            </div>
            {onProject && proposal.project_id && <button type="button" className="button button-secondary button-small" onClick={() => onProject(proposal.project_id!)}>Abrir projeto</button>}
          </li>)}
        </ul> : onBrowse ? <p className="clients-muted clients-activity-empty">Nenhuma proposta ativa vinculada a este cliente.</p> :
          <EmptyState title={archived ? 'Nenhuma proposta arquivada' : 'Nenhuma proposta ativa'} text="O histórico mostra as propostas vinculadas a este cliente." />}
  </section>
}

