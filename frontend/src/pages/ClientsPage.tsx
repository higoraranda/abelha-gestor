import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow, ArrowUpRight, ChevronLeft, ChevronRight, CircleDollarSign, ContactRound,
  LayoutGrid, List, Plus, Search, Star, X,
} from 'lucide-react'
import ClientProfile from '@/components/clients/ClientProfile'
import NewClientModal from '@/components/clients/NewClientModal'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import type { Client, ClientDetail, ReceivableStatus } from '@/types'
import { civilDate, money, type ContractOption } from '@/types/crm'
import './ClientsPage.css'

interface Props {
  onClientCreated?: (client: Client) => void
  onClientDeleted?: (id: string) => void
  focusId?: string
  focusContractId?: string
  onCloseProfile?: () => void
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

const PAGE_SIZE = 24
const FINANCE: Record<ReceivableStatus, string> = {
  open: 'A vencer', overdue: 'Em atraso', paid: 'Em dia', cancelled: 'Cancelada',
}

function initials(name: string | null) {
  return name?.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR') || '?'
}

export default function ClientsPage({
  onClientCreated, onClientDeleted, focusId, focusContractId, onCloseProfile, ...profileActions
}: Props) {
  const [search, setSearch] = useState('')
  const [service, setService] = useState('')
  const [financial, setFinancial] = useState('')
  const [favorites, setFavorites] = useState(false)
  const [sort, setSort] = useState('recent')
  const [view, setView] = useState<'cards' | 'list'>('cards')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(focusId || '')
  const [showNew, setShowNew] = useState(false)
  const [pendingFavorite, setPendingFavorite] = useState<string | null>(null)
  const [error, setError] = useState('')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const shouldFocus = useRef(Boolean(focusId))
  const returnFocusId = useRef('')

  const query = new URLSearchParams({ search, service, financial, favorites: String(favorites), sort, page: String(page), limit: String(PAGE_SIZE) })
  const clients = useRemote<Client[]>('/api/v1/clients?' + query)
  const detail = useRemote<ClientDetail>(selected ? '/api/v1/clients/' + encodeURIComponent(selected) : null)
  const contracts = useRemote<ContractOption[]>('/api/v1/crm/contracts')
  const services = [...new Set((contracts.data || []).filter(contract => contract.status !== 'cancelled').map(contract => contract.service_name))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const total = clients.data?.[0]?.totalCount || 0
  const lastPage = Math.max(page, Math.ceil(total / PAGE_SIZE))
  const hasFilters = Boolean(search || service || financial || favorites)

  const shownClientId = detail.data?.id
  useEffect(() => {
    if (!shouldFocus.current) return
    const opener = !selected && returnFocusId.current && document.getElementById('client-name-' + returnFocusId.current)
    if (!selected || shownClientId) shouldFocus.current = false
    if (opener) opener.focus()
    else if (document.activeElement === document.body || !selected || !shownClientId) titleRef.current?.focus()
  }, [selected, shownClientId])

  function openProfile(id: string) {
    returnFocusId.current = id
    shouldFocus.current = true
    setError('')
    setSelected(id)
  }

  function closeProfile(restoreFocus = true) {
    if (!restoreFocus) returnFocusId.current = ''
    shouldFocus.current = true
    setError('')
    setSelected('')
    if (selected === focusId) onCloseProfile?.()
  }

  function resetFilters() {
    setSearch('')
    setService('')
    setFinancial('')
    setFavorites(false)
    setPage(1)
  }

  async function favorite(client: Client) {
    if (pendingFavorite) return
    setPendingFavorite(client.id)
    setError('')
    try {
      await api.patch('/api/v1/clients/' + encodeURIComponent(client.id), { favorite: !client.favorite })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível atualizar os favoritos.')
    } finally {
      setPendingFavorite(null)
    }
  }

  function favoriteButton(client: Client) {
    const action = client.favorite ? 'Remover dos favoritos' : 'Marcar como favorito'
    return <button type="button" className="clients-favorite" title={action}
      aria-label={action + ': ' + (client.name || 'Contato sem nome')} aria-pressed={Boolean(client.favorite)}
      disabled={Boolean(pendingFavorite)} onClick={() => void favorite(client)}>
      <Star size={17} fill={client.favorite ? 'currentColor' : 'none'} />
    </button>
  }

  return <div className="module-page clients-page">
    {selected ? <>
      <nav aria-label="Navegação do cliente" className="clients-breadcrumb">
        <button type="button" onClick={() => closeProfile()}><ChevronLeft size={17} aria-hidden="true" /> Voltar para clientes</button>
      </nav>
      {error && <p role="alert" className="form-error clients-error">{error}</p>}
      {detail.data ? <ClientProfile key={detail.data.id} client={detail.data} titleRef={titleRef} focusContractId={selected===focusId?focusContractId:undefined}
        favoriteAction={favoriteButton(detail.data)}
        onDeleted={() => {
          if (clients.data?.length === 1 && page > 1) setPage(page - 1)
          closeProfile(false)
          onClientDeleted?.(selected)
        }} {...profileActions} /> :
        <section className="clients-surface clients-profile-placeholder">
          <h1 ref={titleRef} tabIndex={-1}>Perfil do cliente</h1>
          {detail.error ? <ErrorState message={detail.error} retry={detail.reload} /> : <LoadingState />}
        </section>}
    </> : <>
      <header className="page-heading clients-heading">
        <div>
          <h1 ref={titleRef} tabIndex={-1}>Clientes</h1>
          <p className="page-subtitle">Carteira comercial e serviços contratados.</p>
        </div>
        {!hasFilters && clients.data && <p className="clients-heading-count" aria-live="polite">
          <span className="clients-heading-symbol"><ContactRound size={20} aria-hidden="true"/></span>
          <span><strong>{total.toLocaleString('pt-BR')}</strong><small>{total === 1 ? 'contato na carteira' : 'contatos na carteira'}</small></span>
        </p>}
        <button type="button" className="button button-primary" onClick={() => setShowNew(true)}><Plus size={18} /> Novo contato</button>
      </header>
      <section aria-label="Diretório de clientes" className="clients-results" aria-busy={clients.loading}>
      <section className="clients-controls" aria-label="Filtros de clientes">
        <div className="clients-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" aria-label="Buscar clientes" value={search} placeholder="Nome, e-mail, WhatsApp ou serviço"
            onChange={event => { setSearch(event.target.value); setPage(1) }} />
          {search && <button type="button" aria-label="Limpar busca" onClick={() => { setSearch(''); setPage(1) }}><X size={16} /></button>}
        </div>
        <select aria-label="Serviço contratado" value={service} onChange={event => { setService(event.target.value); setPage(1) }}>
          <option value="">Todos os serviços</option>
          {service && !services.includes(service) && <option value={service}>{service}</option>}
          {services.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <select aria-label="Situação financeira" value={financial} onChange={event => { setFinancial(event.target.value); setPage(1) }}>
          <option value="">Todas as cobranças</option>
          <option value="open">A vencer</option>
          <option value="overdue">Em atraso</option>
          <option value="paid">Em dia</option>
          <option value="none">Sem cobranças</option>
        </select>
        <button type="button" className="button button-secondary clients-filter-favorite" aria-pressed={favorites}
          onClick={() => { setFavorites(!favorites); setPage(1) }}>
          <Star size={16} fill={favorites ? 'currentColor' : 'none'} /> Favoritos
        </button>
        <div className="clients-actions clients-display-controls">
          <label className="clients-sort">
            <ArrowDownWideNarrow size={17} aria-hidden="true" />
            <select aria-label="Ordenar clientes" value={sort} onChange={event => { setSort(event.target.value); setPage(1) }}>
              <option value="recent">Mais recentes</option>
              <option value="name_asc">Nome de A a Z</option>
              <option value="name_desc">Nome de Z a A</option>
              <option value="renewal">Fim de vigência</option>
            </select>
          </label>
          <div className="clients-view-toggle" role="group" aria-label="Visualização de clientes">
            <button type="button" title="Cartões" aria-label="Cartões" aria-pressed={view === 'cards'} onClick={() => setView('cards')}><LayoutGrid size={17} /></button>
            <button type="button" title="Lista" aria-label="Lista" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={18} /></button>
          </div>
        </div>
      </section>
        <div className="clients-results-bar">
          <p aria-live="polite"><strong>{hasFilters ? 'Resultados' : 'Sua carteira'}</strong>
            {hasFilters && clients.data && <span>{total.toLocaleString('pt-BR')} {total === 1 ? 'contato' : 'contatos'}</span>}
          </p>
        </div>
        {error && <p role="alert" className="form-error clients-error">{error}</p>}
        {clients.error ? <div className="clients-surface"><ErrorState message={clients.error} retry={clients.reload} /></div> :
          clients.loading && !clients.data ? <div className="clients-surface"><LoadingState /></div> :
          !clients.data?.length ? <div className="clients-surface">
            <EmptyState title={hasFilters ? 'Nenhum contato encontrado' : 'Sua carteira começa aqui'}
              text={hasFilters ? 'Ajuste a busca ou os filtros para ver outros contatos.' : 'Cadastre um cliente ou prospect para reunir seus dados, contratos e próximos passos.'}>
              {hasFilters ? <button type="button" className="button button-secondary" onClick={resetFilters}>Limpar filtros</button> :
                <button type="button" className="button button-primary" onClick={() => setShowNew(true)}>Cadastrar contato</button>}
            </EmptyState>
          </div> : <ul className={'clients-collection clients-collection--' + view}>
            {clients.data.map(client => {
              const name = client.name?.trim() || 'Contato sem nome'
              return <li key={client.id} className="clients-surface clients-entry">
                <div className="clients-entry-identity">
                  <span className="clients-avatar" aria-hidden="true">{initials(client.name)}</span>
                  <div>
                    <h2><button type="button" id={'client-name-' + client.id} onClick={() => openProfile(client.id)}>{name}</button></h2>
                    <p><ContactRound size={14} aria-hidden="true" />{client.email || client.whatsapp || 'Sem canal de contato'}</p>
                  </div>
                </div>
                <dl className="clients-entry-details">
                  <div><dt>Serviço</dt><dd>{client.activeService || 'Sem contrato'}</dd></div>
                  <div><dt>Mensalidade</dt><dd>{client.monthlyFee == null ? '—' : money(client.monthlyFee)}</dd></div>
                  <div className="clients-entry-renewal"><dt>Fim da vigência</dt><dd>{client.contractEndDate ? civilDate(client.contractEndDate) : '—'}</dd></div>
                </dl>
                <div className="clients-entry-footer">
                  <span className={'status-pill status-' + (client.financialStatus || 'neutral')}>
                    <CircleDollarSign size={13} aria-hidden="true" />{client.financialStatus ? FINANCE[client.financialStatus] : 'Sem cobranças'}
                  </span>
                  <button type="button" className="clients-open-link" aria-label={'Abrir perfil de ' + name} onClick={() => openProfile(client.id)}>
                    Ver perfil <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                </div>
                {favoriteButton(client)}
              </li>
            })}
          </ul>}
        {lastPage > 1 && <nav className="clients-pagination" aria-label="Paginação de clientes">
          <button type="button" className="button button-secondary" disabled={page <= 1 || clients.loading} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /> Anterior</button>
          <span aria-live="polite">Página {page} de {lastPage}</span>
          <button type="button" className="button button-secondary" disabled={page >= lastPage || clients.loading} onClick={() => setPage(page + 1)}>Próxima <ChevronRight size={16} /></button>
        </nav>}
      </section>
    </>}
    {showNew && <NewClientModal onClose={() => setShowNew(false)} onCreate={client => {
      openProfile(client.id)
      onClientCreated?.(client)
    }} />}
  </div>
}
