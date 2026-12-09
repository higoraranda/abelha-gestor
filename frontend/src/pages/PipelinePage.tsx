import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownUp, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, ChevronDown, CircleCheck, CircleX,
  Columns3, FileText, Funnel, List, Plus, Search, Target, TrendingUp, Trophy, UserRound, X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { agendaDate, agendaTime } from '@/lib/time'
import { useRemote } from '@/hooks/useRemote'
import Modal from '@/components/ui/Modal'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import ContractModal from '@/components/clients/ContractModal'
import { civilDate, money, today, STAGE_LABELS, OPEN_STAGES } from '@/types/crm'
import type { Opportunity, OpportunityPage, Stage } from '@/types/crm'
import type { Client } from '@/types'
import './PipelinePage.css'

type Layout = 'board' | 'list'
type Sort = '' | 'closing' | 'amount'
type EditorMode = { kind: 'create'; stage?: Stage } | { kind: 'edit'; opportunity: Opportunity }

interface PipelineActions {
  onGrowth?: (id: string) => void
  onQuote?: (opportunity: Opportunity) => void
  onClient?: (id: string) => void
  onProposals?: (clientId: string) => void
  onAgenda?: (reminderId: string) => void
}

interface PipelineProps extends PipelineActions {
  focusId?: string
  initialClient?: string
  onClearClient?: () => void
}

interface Relationship {
  nextAction: { id: string; title: string; due_at: string; completed: boolean } | null
}

const PAGE_SIZE = 60
const ALL_STAGES = Object.keys(STAGE_LABELS) as Stage[]
const CLOSED_STAGES = ['won', 'lost'] as const
const CLOSING_LABEL = 'Fechamento previsto'

function StageBadge({ stage }: { stage: Stage }) {
  return <span className="pipeline-stage" data-stage={stage}><i aria-hidden="true" />{STAGE_LABELS[stage]}</span>
}

function ClosingDate({ date, open }: { date: string; open: boolean }) {
  const overdue = open && Boolean(date) && date.slice(0, 10) < today()
  return <span className="pipeline-closing-date">
    <CalendarDays size={14} aria-hidden="true" />
    <time dateTime={date.slice(0, 10)}>{civilDate(date)}</time>
    {overdue && <small>Em atraso</small>}
  </span>
}

export default function PipelinePage({ focusId, initialClient, onClearClient, ...actions }: PipelineProps) {
  const [layout, setLayout] = useState<Layout>(focusId || initialClient ? 'list' : 'board')
  const [search, setSearch] = useState('')
  const [stage, setStage] = useState<Stage | ''>('')
  const [sort, setSort] = useState<Sort>('')
  const [page, setPage] = useState(1)
  const [focus, setFocus] = useState(focusId)
  const [editing, setEditing] = useState<EditorMode | null>(null)
  const [conversion, setConversion] = useState<Opportunity | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<Stage | null>(null)
  const stageFilterRef = useRef<HTMLSelectElement>(null)
  const keepMoveFocus = useRef<string | null>(null)

  const params = new URLSearchParams({ search, page: String(page), limit: String(PAGE_SIZE) })
  if (layout === 'board') params.set('scope', 'open')
  if (stage) params.set('stage', stage)
  if (sort) params.set('sort', sort)
  if (focus) params.set('opportunityId', focus)
  if (initialClient) params.set('clientId', initialClient)

  const result = useRemote<OpportunityPage>('/api/v1/crm/opportunities?' + params)
  const { data, loading, reload } = result
  const items = data?.items ?? []
  const total = data?.total ?? 0
  const summary = data?.summary
  const filtered = Boolean(search.trim() || stage || initialClient || focus)
  const pages = Math.ceil(total / PAGE_SIZE)
  const visibleItems = layout === 'board' ? items.filter(item => OPEN_STAGES.includes(item.stage)) : items

  useEffect(() => {
    if (loading || !keepMoveFocus.current) return
    const activeControl = document.getElementById('pipeline-move-' + keepMoveFocus.current) ?? stageFilterRef.current
    keepMoveFocus.current = null
    if (!document.activeElement || document.activeElement === document.body) activeControl?.focus()
  }, [loading])

  function filterStage(next: Stage | '') {
    setStage(next)
    setPage(1)
    if (next === 'won' || next === 'lost') setLayout('list')
  }

  function chooseLayout(next: Layout) {
    if (layout === next) return
    setLayout(next)
    setPage(1)
    if (next === 'board' && (stage === 'won' || stage === 'lost')) setStage('')
  }

  function changeSearch(next: string) {
    setSearch(next)
    setPage(1)
  }

  function clearFilters() {
    if (initialClient && onClearClient) onClearClient()
    setSearch('')
    setStage('')
    setFocus(undefined)
    setPage(1)
  }

  function goBackIfPageEmpties() {
    if (page > 1 && items.length === 1) setPage(page - 1)
  }

  function startConversion(opportunity: Opportunity) {
    setError('')
    setMessage('')
    setConversion(opportunity)
  }

  async function move(opportunity: Opportunity, next: Stage, restoreFocus = false) {
    if (busy || loading || opportunity.stage === next || opportunity.stage === 'won') return
    if (next === 'won') {
      startConversion(opportunity)
      return
    }

    setBusy(opportunity.id)
    setError('')
    setMessage('')
    try {
      await api.patch('/api/v1/crm/opportunities/' + opportunity.id, { stage: next })
      if (restoreFocus) keepMoveFocus.current = opportunity.id
      if ((stage && stage !== next) || (layout === 'board' && next === 'lost')) goBackIfPageEmpties()
      reload()
      setMessage(opportunity.title + ' movida para ' + STAGE_LABELS[next] + '.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível mover a oportunidade.')
    } finally {
      setBusy(null)
    }
  }

  function afterSave(savedStage: Stage) {
    if (editing?.kind === 'create') {
      setPage(1)
      setFocus(undefined)
      setSearch('')
      if (stage && stage !== savedStage) setStage('')
    } else if ((stage && stage !== savedStage) || (layout === 'board' && savedStage === 'lost')) {
      goBackIfPageEmpties()
    }
    setEditing(null)
    setMessage(editing?.kind === 'create' ? 'Oportunidade cadastrada.' : 'Oportunidade atualizada.')
    reload()
  }

  const viewLabel = layout === 'board' ? 'Oportunidades abertas' : 'Oportunidades'

  return <div className="module-page pipeline-page">
    <header className="pipeline-heading">
      <div>
        <h1>Pipeline comercial</h1>
        <p>Acompanhe suas negociações até a contratação.</p>
      </div>
      <section className="pipeline-metrics" aria-label="Resumo do filtro atual" aria-busy={loading}>
        <div className="pipeline-metric">
          <span className="pipeline-metric-icon"><Target size={18} aria-hidden="true" /></span>
          <div><p className="pipeline-metric-label">{summary ? (summary.open_count === 1 ? '1 oportunidade aberta' : summary.open_count + ' oportunidades abertas') : 'Oportunidades abertas'}</p>
            <p className="pipeline-metric-number">{summary ? money(summary.open_value) : '—'}</p></div>
        </div>
        <div className="pipeline-metric">
          <span className="pipeline-metric-icon"><TrendingUp size={18} aria-hidden="true" /></span>
          <div><p className="pipeline-metric-label">Previsão ponderada</p><p className="pipeline-metric-number">{summary ? money(summary.weighted_value) : '—'}</p></div>
        </div>
        <div className="pipeline-metric-context">Previsão calculada pelo valor e pela probabilidade de cada negociação aberta.</div>
      </section>
    </header>

    <div className="pipeline-toolbar" role="group" aria-label="Controles do pipeline">
      <div className="pipeline-search">
        <Search size={17} aria-hidden="true" />
        <input aria-label="Buscar oportunidades" placeholder="Buscar oportunidade ou cliente" value={search} onChange={event => changeSearch(event.target.value)} />
        {search && <button type="button" className="pipeline-icon" aria-label="Limpar busca" onClick={() => changeSearch('')}><X size={15} aria-hidden="true" /></button>}
      </div>
      <label className="pipeline-choice">
        <Funnel size={15} aria-hidden="true" />
        <select ref={stageFilterRef} aria-label="Filtrar etapa" value={stage} onChange={event => filterStage(event.target.value as Stage | '')}>
          <option value="">Todas as etapas</option>
          {ALL_STAGES.map(key => <option key={key} value={key}>{STAGE_LABELS[key]}</option>)}
        </select>
        <ChevronDown size={13} aria-hidden="true" />
      </label>
      <label className="pipeline-choice">
        <ArrowDownUp size={15} aria-hidden="true" />
        <select aria-label="Ordenar oportunidades" value={sort} onChange={event => {
          setSort(event.target.value as Sort)
          setPage(1)
        }}>
          <option value="">Mais recentes</option>
          <option value="closing">Fechamento mais próximo</option>
          <option value="amount">Maior valor</option>
        </select>
        <ChevronDown size={13} aria-hidden="true" />
      </label>
      <div className="pipeline-layout" role="group" aria-label="Visualização do pipeline">
        <button type="button" aria-pressed={layout === 'board'} onClick={() => chooseLayout('board')}><Columns3 size={16} aria-hidden="true" /> Quadro</button>
        <button type="button" aria-pressed={layout === 'list'} onClick={() => chooseLayout('list')}><List size={17} aria-hidden="true" /> Lista</button>
      </div>
      <button type="button" className="button button-primary pipeline-new" onClick={() => setEditing({
        kind: 'create',
        stage: stage && OPEN_STAGES.includes(stage) ? stage : undefined,
      })}>
        <Plus size={17} aria-hidden="true" /> Nova oportunidade
      </button>
      <div className="pipeline-closed" role="group" aria-label="Atalhos de oportunidades encerradas">
        {CLOSED_STAGES.map(key => {
          const Icon = key === 'won' ? CircleCheck : CircleX
          return <button type="button" data-stage={key} key={key} aria-pressed={stage === key} onClick={() => filterStage(stage === key ? '' : key)}>
            <Icon size={15} aria-hidden="true" /> {key === 'won' ? 'Ganhas' : 'Perdidas'}
          </button>
        })}
      </div>
    </div>

    {(initialClient || focus) && <div className="pipeline-context">
      <span><UserRound size={15} aria-hidden="true" /> {initialClient
        ? items[0]?.client_name ?? 'Oportunidades deste contato'
        : 'Oportunidade selecionada'}</span>
      <button type="button" className="pipeline-text-button" onClick={clearFilters}>Ver todas <X size={14} aria-hidden="true" /></button>
    </div>}

    <div className="pipeline-result-bar">
      <div aria-live="polite" aria-atomic="true">
        <h2>{viewLabel}</h2>
        {!!data && <span>{total === 1 ? '1 resultado' : total + ' resultados'}</span>}
      </div>

    </div>

    {error && <p role="alert" className="form-error">{error}</p>}
    <span className="pipeline-sr-only" role="status">{message}</span>

    {loading && !data ? <div className="pipeline-results"><LoadingState /></div>
      : result.error ? <div className="pipeline-results"><ErrorState message={result.error} retry={reload} /></div>
        : layout === 'board' && (visibleItems.length > 0 || !filtered && page === 1) ?
          <div className="pipeline-board" role="region" aria-label="Quadro de oportunidades" tabIndex={0} aria-busy={loading}>
            {OPEN_STAGES.map(column => {
              const opportunities = visibleItems.filter(item => item.stage === column)
              const columnSummary = summary?.stages?.[column]
              return <section key={column} className="pipeline-column" aria-label={STAGE_LABELS[column]} data-stage={column} data-drop={dropTarget === column || undefined}
                onDragOver={event => {
                  const opportunity = visibleItems.find(item => item.id === dragged)
                  if (!opportunity || opportunity.stage === column || busy || loading) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  setDropTarget(column)
                }}
                onDragLeave={event => {
                  if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
                  setDropTarget(null)
                }}
                onDrop={event => {
                  event.preventDefault()
                  const item = visibleItems.find(opportunity => opportunity.id === dragged && opportunity.id === event.dataTransfer.getData('text/plain'))
                  setDragged(null)
                  setDropTarget(null)
                  if (item) void move(item, column)
                }}>
                <header className="pipeline-column-heading">
                  <div>
                    <h3><i aria-hidden="true" />{STAGE_LABELS[column]} {columnSummary && <small>{columnSummary.count}</small>}</h3>
                    {columnSummary && <p>{money(columnSummary.value)}</p>}
                  </div>
                  <button type="button" className="pipeline-icon" aria-label={'Nova oportunidade em ' + STAGE_LABELS[column]} onClick={() => setEditing({ kind: 'create', stage: column })}>
                    <Plus size={17} aria-hidden="true" />
                  </button>
                </header>
                <div className="pipeline-column-cards">
                  {opportunities.map(opportunity => <article key={opportunity.id} className="pipeline-card" draggable={!busy && !loading} data-dragged={dragged === opportunity.id || undefined} onDragStart={event => {
                    event.dataTransfer.setData('text/plain', opportunity.id)
                    event.dataTransfer.effectAllowed = 'move'
                    setDragged(opportunity.id)
                  }} onDragEnd={() => { setDragged(null); setDropTarget(null) }}>
                    <ClosingDate date={opportunity.expected_close} open />
                    <h4><button type="button" className="pipeline-title-button" onClick={() => setEditing({ kind: 'edit', opportunity })}>
                      <span>{opportunity.title}</span><ArrowUpRight size={16} aria-hidden="true" />
                    </button></h4>
                    <p className="pipeline-card-client">{opportunity.client_name ?? 'Contato sem nome'}</p>
                    <div className="pipeline-card-value"><strong>{money(opportunity.amount)}</strong><span title={money(opportunity.weighted_value) + ' ponderados'}>{opportunity.probability}%</span></div>
                    <footer className="pipeline-card-actions">
                      <label>
                        <span className="pipeline-sr-only">Mover {opportunity.title}</span>
                        <select id={'pipeline-move-' + opportunity.id} aria-label={'Etapa de ' + opportunity.title} value={opportunity.stage} disabled={Boolean(busy) || loading}
                          onChange={event => void move(opportunity, event.target.value as Stage, true)}>
                          {ALL_STAGES.map(key => <option key={key} value={key}>{key === opportunity.stage ? 'Mover etapa' : STAGE_LABELS[key]}</option>)}
                        </select>
                      </label>
                      <button type="button" className="pipeline-icon" aria-label={'Confirmar ' + opportunity.title + ' como ganho'} title="Confirmar como ganho" disabled={Boolean(busy) || loading} onClick={() => startConversion(opportunity)}>
                        <Trophy size={15} aria-hidden="true" />
                      </button>
                    </footer>
                  </article>)}
                  {!opportunities.length && <p className="pipeline-column-empty">{columnSummary?.count ? 'Sem registros nesta página' : 'Nenhuma oportunidade'}</p>}
                </div>
              </section>
            })}
          </div>
          : layout === 'list' && items.length ? <div className="pipeline-results pipeline-table-wrap" role="region" aria-label="Lista de oportunidades" tabIndex={0} aria-busy={loading}>
            <table className="pipeline-table">
              <thead><tr>
                <th scope="col">Oportunidade</th><th scope="col">Cliente</th><th scope="col">Etapa</th><th scope="col">Valor</th>
                <th scope="col">Ponderado</th><th scope="col">{CLOSING_LABEL}</th>
              </tr></thead>
              <tbody>{items.map(opportunity => <tr key={opportunity.id}>
                <td><button type="button" className="pipeline-title-button" onClick={() => setEditing({ kind: 'edit', opportunity })}>{opportunity.title}<ArrowUpRight size={15} aria-hidden="true" /></button></td>
                <td>{opportunity.client_name ?? 'Contato sem nome'}</td>
                <td><StageBadge stage={opportunity.stage} /></td>
                <td className="pipeline-table-value">{money(opportunity.amount)}</td>
                <td className="pipeline-table-weighted">{money(opportunity.weighted_value)}<small>{opportunity.probability}% de probabilidade</small></td>
                <td><ClosingDate date={opportunity.expected_close} open={OPEN_STAGES.includes(opportunity.stage)} /></td>
              </tr>)}</tbody>
            </table>
          </div>
            : <div className="pipeline-results"><EmptyState title={filtered || page > 1 ? 'Nenhuma oportunidade encontrada' : 'Nenhuma oportunidade cadastrada'}
              text={page > 1 ? 'Volte à página anterior para continuar.' : filtered ? 'Ajuste os filtros para ampliar a busca.' : 'Cadastre uma negociação e acompanhe suas próximas etapas.'}>
              {page === 1 && (filtered
                ? <button type="button" className="button button-secondary" onClick={clearFilters}>Limpar filtros</button>
                : <button type="button" className="button button-primary" onClick={() => setEditing({ kind: 'create' })}>Cadastrar oportunidade</button>)}
            </EmptyState></div>}

    {(pages > 1 || page > 1) && !result.error && <nav className="pipeline-pagination" aria-label="Páginas do pipeline">
      <span>Página {page}{pages ? ' de ' + pages : ''}</span>
      <div>
        <button type="button" className="button button-secondary" disabled={page === 1 || loading} onClick={() => setPage(page - 1)}><ArrowLeft size={15} aria-hidden="true" /> Anterior</button>
        <button type="button" className="button button-secondary" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>Próxima <ArrowRight size={15} aria-hidden="true" /></button>
      </div>
    </nav>}

    {editing && <OpportunityEditor {...actions} initialClient={initialClient} initialStage={editing.kind === 'create' ? editing.stage : undefined}
      opportunity={editing.kind === 'edit' ? editing.opportunity : undefined} onClose={() => setEditing(null)}
      onSaved={afterSave} onWin={opportunity => { setEditing(null); startConversion(opportunity) }} />}
    {conversion && <ContractModal clientId={conversion.client_id} opportunity={conversion} onClose={() => setConversion(null)} onSaved={() => {
      if (layout === 'board' || stage) goBackIfPageEmpties()
      reload()
      setMessage('Contratação confirmada.')
    }} />}
  </div>
}

interface EditorProps extends PipelineActions {
  opportunity?: Opportunity
  initialClient?: string
  initialStage?: Stage
  onClose: () => void
  onSaved: (stage: Stage) => void
  onWin: (opportunity: Opportunity) => void
}

function OpportunityEditor({ opportunity, initialClient, initialStage, onGrowth, onQuote, onClient, onProposals, onAgenda, onClose, onSaved, onWin }: EditorProps) {
  const [query, setQuery] = useState('')
  const clients = useRemote<Client[]>(initialClient || opportunity ? null : '/api/v1/clients?limit=100&search=' + encodeURIComponent(query))
  const selectedClient = useRemote<Client>(initialClient && !opportunity ? '/api/v1/clients/' + encodeURIComponent(initialClient) : null)
  const relationship = useRemote<Relationship>(opportunity && onAgenda ? '/api/v1/crm/relationships/' + encodeURIComponent(opportunity.client_id) : null)
  const [clientSelection, setClientSelection] = useState<Client>()
  const [form, setForm] = useState({
    title: opportunity?.title ?? '',
    description: opportunity?.description ?? '',
    client_id: opportunity?.client_id ?? initialClient ?? '',
    amount: opportunity?.amount ?? 0,
    expected_close: opportunity?.expected_close.slice(0, 10) ?? today(),
    stage: opportunity?.stage ?? initialStage ?? 'qualification',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const locked = opportunity?.stage === 'won'
  const opportunityOpen = Boolean(opportunity && OPEN_STAGES.includes(opportunity.stage))
  const dirty = Boolean(opportunity && (
    form.title !== opportunity.title || form.description !== (opportunity.description ?? '') || form.amount !== opportunity.amount
    || form.expected_close !== opportunity.expected_close.slice(0, 10) || form.stage !== opportunity.stage
  ))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || locked) return
    setBusy(true)
    setError('')
    try {
      if (opportunity) {
        const { title, description, amount, expected_close, stage } = form
        await api.patch('/api/v1/crm/opportunities/' + opportunity.id, { title, description, amount, expected_close, stage })
      } else {
        const created = await api.post<Opportunity>('/api/v1/crm/opportunities', form)
        if (initialClient && onGrowth) onGrowth(created.id)
      }
      onSaved(form.stage)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a oportunidade.')
    } finally {
      setBusy(false)
    }
  }

  const nextAction = relationship.data?.nextAction
  const hasLinks = Boolean(onClient || onProposals || onGrowth)
  const availableStages: Stage[] = opportunity ? [...OPEN_STAGES, 'lost', ...(locked ? ['won' as const] : [])] : OPEN_STAGES

  return <Modal title={opportunity ? 'Detalhes da oportunidade' : 'Nova oportunidade'} onClose={() => { if (!busy) onClose() }}>
    <div className="pipeline-editor">
      {opportunity && <section className="pipeline-detail-hero" data-stage={opportunity.stage} aria-label="Resumo da negociação">
        <div className="pipeline-detail-top">
          <StageBadge stage={opportunity.stage} />
          <ClosingDate date={opportunity.expected_close} open={opportunityOpen} />
        </div>
        <h3>{opportunity.title}</h3>
        <p>{opportunity.client_name ?? 'Contato sem nome'}</p>
        <div className="pipeline-detail-amount">
          <strong>{money(opportunity.amount)}</strong>
          {opportunityOpen && <span>{opportunity.probability}% · {money(opportunity.weighted_value)} ponderados</span>}
        </div>
      </section>}

      {opportunity && (hasLinks || onAgenda) && <section className="pipeline-connections" aria-label="Relacionamento do cliente">
        {hasLinks && <div className="pipeline-detail-links">
          {onClient && <button type="button" className="pipeline-text-button" disabled={busy || dirty} onClick={() => onClient(opportunity.client_id)}><UserRound size={15} aria-hidden="true" /> Abrir cliente</button>}
          {onProposals && <button type="button" className="pipeline-text-button" disabled={busy || dirty} onClick={() => onProposals(opportunity.client_id)}><FileText size={15} aria-hidden="true" /> Histórico de propostas</button>}
          {onGrowth && <button type="button" className="pipeline-text-button" disabled={busy || dirty} onClick={() => onGrowth(opportunity.id)}><TrendingUp size={15} aria-hidden="true" /> Abrir Growth</button>}
        </div>}
        {onAgenda && <div className="pipeline-next-action">
          <CalendarDays size={17} aria-hidden="true" />
          <div>
            <h3>Próxima ação</h3>
            {relationship.error ? <p role="status">Próxima ação indisponível.</p> : relationship.loading && !relationship.data
              ? <p role="status">Consultando agenda…</p>
              : nextAction ? <><p>{nextAction.title}</p><time dateTime={nextAction.due_at}>{civilDate(agendaDate(nextAction.due_at))}, {agendaTime(nextAction.due_at)}</time>{nextAction.completed && <span> · Concluída</span>}</>
                : <p>Nenhum compromisso vinculado.</p>}
          </div>
          {nextAction && <button type="button" className="pipeline-text-button" disabled={busy || dirty} onClick={() => onAgenda(nextAction.id)}>Ver na agenda <ArrowUpRight size={15} aria-hidden="true" /></button>}
        </div>}
      </section>}

      <form className="crm-form pipeline-editor-form" onSubmit={save} aria-label={opportunity ? 'Editar oportunidade' : 'Cadastrar oportunidade'}>
        {!opportunity && <>
          {!initialClient && <label>Encontrar cliente ou prospect<input placeholder="Buscar por nome, email ou WhatsApp" value={query} onChange={event => setQuery(event.target.value)} /></label>}
          <label>Cliente<select required disabled={Boolean(initialClient)} value={form.client_id} onChange={event => {
            const id = event.target.value
            setClientSelection(clients.data?.find(client => client.id === id))
            setForm({ ...form, client_id: id })
          }}>
            <option value="">{selectedClient.loading ? 'Carregando contato…' : 'Selecione um contato'}</option>
            {selectedClient.data && <option value={selectedClient.data.id}>{selectedClient.data.name}</option>}
            {clientSelection && !clients.data?.some(client => client.id === clientSelection.id) && <option value={clientSelection.id}>{clientSelection.name}</option>}
            {clients.data?.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
          </select></label>
          {(clients.error || selectedClient.error) && <p role="alert" className="form-error">{clients.error || selectedClient.error}</p>}
        </>}
        <label>Oportunidade<input required maxLength={240} disabled={locked} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label>
        <div className="crm-form-grid">
          <label>Valor previsto<input required type="number" min="0.01" max="9999999999.99" step="0.01" disabled={locked} value={form.amount || ''} onChange={event => setForm({ ...form, amount: Number(event.target.value) })} /></label>
          <label>{CLOSING_LABEL}<input type="date" required disabled={locked} value={form.expected_close} onChange={event => setForm({ ...form, expected_close: event.target.value })} /></label>
        </div>
        <label>Etapa<select disabled={locked} value={form.stage} onChange={event => setForm({ ...form, stage: event.target.value as Stage })}>
          {availableStages.map(key => <option key={key} value={key}>{STAGE_LABELS[key]}</option>)}
        </select></label>
        <label>Detalhes<textarea rows={3} maxLength={10000} disabled={locked} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
        {locked && <p className="form-success">Contratação confirmada.</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {dirty && <p className="pipeline-dirty" role="status">Salve as alterações antes de abrir outro módulo ou confirmar a contratação.</p>}
        <footer className="pipeline-editor-footer">
          <div className="pipeline-business-actions">
            {opportunity && opportunityOpen && onQuote && <button type="button" className="button button-primary" disabled={busy || dirty} onClick={() => onQuote(opportunity)}>
              <FileText size={16} aria-hidden="true" /> Criar orçamento
            </button>}
            {opportunity && opportunityOpen && <button type="button" className="button button-secondary" disabled={busy || dirty} onClick={() => onWin(opportunity)}>
              <Trophy size={16} aria-hidden="true" /> Confirmar como ganho
            </button>}
          </div>
          <div className="pipeline-form-actions">
            <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Fechar</button>
            {!locked && <button className={'button ' + (dirty || !opportunity || !onQuote || !opportunityOpen ? 'button-primary' : 'button-secondary')}
              disabled={busy || Boolean(!opportunity && initialClient && !selectedClient.data)}>{busy ? 'Salvando…' : 'Salvar oportunidade'}</button>}
          </div>
        </footer>
      </form>
    </div>
  </Modal>
}
