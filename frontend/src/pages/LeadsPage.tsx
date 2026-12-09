import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, History as HistoryIcon, MapPin, Plus, Search, Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import { useRemote } from '@/hooks/useRemote'
import type { SavedModel } from '@/lib/quoteModels'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import LeadOpportunity, { SourceLink } from './LeadOpportunity'
import { emptyEvidence, emptyManual, errorText, evidenceKinds, initialCriteria, isQualified, leadsPath, levels, localDate, locationName, statuses,
  type Availability, type Criteria, type History, type Manual, type Opportunity, type Results } from './leadIntelligence'
import { growthPath, type Library } from './growthTypes'
import './LeadsPage.css'

const legacyPath = '/api/v1/prospecting/leads/candidates'
const searching = 'Consultando a fonte pública…'
type Candidate = { id: string; source: string; data: { name: string; summary?: string } }

function ManualFields({ busy, onSave }: { busy: boolean; onSave: (lead: Manual) => Promise<boolean> }) {
  const [lead, setLead] = useState(emptyManual)
  const contact = lead.evidence.some(row => row.kind === 'contact')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await onSave(lead)) setLead(emptyManual())
  }
  return <form className="lead-manual crm-form" onSubmit={save}>
    <div className="lead-detail-title"><h3>Registrar oportunidade</h3><p>Use a página original e resuma o que ela mostra em suas palavras.</p></div>
    <fieldset disabled={busy}>
      <div className="lead-form-grid">
        <label>Empresa<input required maxLength={160} value={lead.name} onChange={event => setLead({ ...lead, name: event.target.value })}/></label>
        <label>Site oficial<input type="url" maxLength={1000} placeholder="https://" value={lead.website} onChange={event => setLead({ ...lead, website: event.target.value })}/></label>
        <label className="lead-wide">Endereço comercial<input maxLength={200} value={lead.address} onChange={event => setLead({ ...lead, address: event.target.value })}/></label>
      </div>
      {lead.evidence.map((row, index) => <div className="lead-evidence-editor" key={index}>
        <div className="lead-detail-title"><h4>Fonte {index + 1}</h4>{lead.evidence.length > 1 && <button type="button" className="button button-secondary" onClick={() => setLead({ ...lead, evidence: lead.evidence.filter((_, at) => at !== index) })}>Remover fonte {index + 1}</button>}</div>
        <div className="lead-form-grid">
          <label>Tipo de evidência<select value={row.kind} onChange={event => editEvidence(index, 'kind', event.target.value)}>{Object.entries(evidenceKinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>Data de publicação<input type="date" value={row.publishedOn ?? ''} onChange={event => editEvidence(index, 'publishedOn', event.target.value)}/></label>
          <label className="lead-wide">Página original<input type="url" required maxLength={1000} placeholder="https://" value={row.url} onChange={event => editEvidence(index, 'url', event.target.value)}/></label>
          <label className="lead-wide">Fato observado<textarea required rows={2} maxLength={360} value={row.fact} onChange={event => editEvidence(index, 'fact', event.target.value)}/></label>
        </div>
      </div>)}
      {contact && <div className="lead-form-grid">
        <label>Telefone comercial publicado<input type="tel" maxLength={30} value={lead.phone} onChange={event => setLead({ ...lead, phone: event.target.value })}/></label>
        <label>E-mail comercial publicado<input type="email" maxLength={160} value={lead.email} onChange={event => setLead({ ...lead, email: event.target.value })}/></label>
      </div>}
      <div className="lead-actions">
        {lead.evidence.length < 8 && <button className="button button-secondary" type="button" onClick={() => setLead({ ...lead, evidence: [...lead.evidence, emptyEvidence()] })}>Adicionar fonte</button>}
        <button type="submit" className="button button-primary">Salvar oportunidade</button>
      </div>
    </fieldset>
  </form>

  function editEvidence(index: number, key: keyof Manual['evidence'][number], value: string) {
    setLead(current => ({ ...current, evidence: current.evidence.map((row, at) => at === index ? { ...row, [key]: value } : row) }))
  }
}

type LeadsProps = { onClient: (id: string) => void; onQuote?: (leadId: string) => void; onGrowth?: (clientId:string,leadId:string)=>void; growthProfile?: string }
export default function LeadsPage(props: LeadsProps) {
  const library = useRemote<Library>(props.growthProfile ? growthPath+'/templates' : null)
  if (props.growthProfile && !library.data) return library.error ? <ErrorState message={library.error} retry={library.reload}/> : <LoadingState/>
  const profile = library.data?.templates.find(item => item.id === props.growthProfile && item.kind === 'profile')?.data
  const criteria: Criteria = profile ? { ...initialCriteria, mode:'smart', niche:profile.niche ?? '', city:profile.city ?? '', state:profile.state ?? '',
    region:profile.region ?? '', service:profile.service ?? '', product:profile.objective ?? '', profile:profile.profile ?? '',
    needs:profile.needs ?? '', preferences:[profile.evidence,profile.disqualification].filter(Boolean).join(' · ').slice(0,500) } : initialCriteria
  return <LeadsWorkspace {...props} criteria={criteria}/>
}

function LeadsWorkspace({ onClient, onQuote, onGrowth, criteria }: LeadsProps & { criteria: Criteria }) {
  const availability = useRemote<Availability>(leadsPath + '/availability')
  const history = useRemote<History[]>(availability.data ? leadsPath + '/history' : null)
  const candidates = useRemote<Candidate[]>(legacyPath)
  const [form, setForm] = useState(criteria)
  const models = useRemote<SavedModel[]>(form.mode === 'smart' && availability.data ? '/api/v1/quote-models' : null)
  const [results, setResults] = useState<Results | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [view, setView] = useState('main')
  const [sort, setSort] = useState('priority')
  const [working, setWorking] = useState('')
  const [searchProgress, setSearchProgress] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const active = useRef<AbortController | null>(null)
  const manualId = useRef('')
  useEffect(() => () => active.current?.abort(), [])
  const smart = form.mode === 'smart'
  const automated = smart ? availability.data?.smart : availability.data?.local
  const busy = Boolean(working)
  const imported = results?.items.filter(item => item.client_id).length ?? 0
  const eligible = (item: Opportunity) => !item.client_id && item.decision !== 'dismissed'
  const visible = (results?.items ?? []).filter(item => {
    if (!item.data.name.toLocaleLowerCase('pt-BR').includes(filter.toLocaleLowerCase('pt-BR'))) return false
    if (view === 'dismissed') return item.decision === 'dismissed'
    if (item.decision === 'dismissed') return false
    if (view === 'favorites') return item.decision === 'favorite'
    if (view === 'all') return true
    return view === 'potential' ? !isQualified(item) : !item.score || isQualified(item)
  }).sort((left, right) => sort === 'priority' ? (right.score?.value ?? 0) - (left.score?.value ?? 0) || compare(left, right) : compare(left, right))

  function compare(left: Opportunity, right: Opportunity) { return left.data.name.localeCompare(right.data.name, 'pt-BR') }
  function field<K extends keyof Criteria>(key: K, value: Criteria[K]) {
    manualId.current = ''
    setForm(current => ({ ...current, [key]: value }))
  }
  function fieldsForRequest(criteria: Criteria) { return { ...criteria, level: criteria.mode === 'local' ? 'deep' : criteria.level } }
  function show(next: Results, all = false) { setResults(next); setSelected([]); setView(all || next.criteria.mode === 'smart' ? 'all' : 'main'); setFilter('') }
  async function perform<T>(message: string, work: () => Promise<T>): Promise<T | undefined> {
    if (busy) return
    setWorking(message); setError(''); setStatus('')
    try { return await work() }
    catch (failure) { setError(errorText(failure)) }
    finally { setWorking('') }
  }
  async function search(criteria: Criteria) {
    if (!automated || active.current) return
    await perform(searching, async () => {
      const controller = new AbortController()
      active.current = controller
      const id = crypto.randomUUID()
      let timer: ReturnType<typeof setTimeout>
      const poll = async () => {
        try {
          const current = await api.get<Results>(leadsPath + '/history/' + id, controller.signal)
          if (!controller.signal.aborted && current.status === 'running') setSearchProgress(current.detail ?? '')
        } catch { /* The search can begin before the history row exists. */ }
        if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 2500)
      }
      timer = setTimeout(() => void poll(), 2500)
      try {
        const next = await api.post<Results>(leadsPath + '/search', { ...fieldsForRequest(criteria), id }, controller.signal)
        if (!controller.signal.aborted) { show(next); manualId.current = '' }
      } catch (failure) {
        if (!controller.signal.aborted) throw failure
      } finally {
        if (controller.signal.aborted) { setStatus('Busca cancelada.'); history.reload() }
        controller.abort()
        clearTimeout(timer)
        setSearchProgress('')
        active.current = null
      }
    })
  }
  async function addManual(lead: Manual) {
    const next = await perform('Salvando oportunidade e evidências…', () => {
      if (!form.niche || !smart && ((!form.city && !form.region) || !form.state) || smart && !form.service) {
        throw new Error('Preencha os critérios da pesquisa antes de salvar.')
      }
      manualId.current ||= crypto.randomUUID()
      return api.post<Results>(leadsPath + '/manual', { id: manualId.current, criteria: fieldsForRequest(form), lead })
    })
    if (!next) return false
    show(next, true); setStatus('Oportunidade registrada no histórico.')
    return true
  }
  async function openHistory(run: History) {
    const next = await perform('Abrindo pesquisa…', () => api.get<Results>(leadsPath + '/history/' + run.id))
    if (!next) return
    show(next); setForm(next.criteria); manualId.current = ''
  }
  async function importItems(ids: string[]) {
    const rows = await perform('Importando para o CRM…', () => api.post<{ id: string; client_id: string }[]>(leadsPath + '/import', { ids }))
    if (!rows) return
    setResults(current => current && ({ ...current, items: current.items.map(item => ({ ...item, client_id: rows.find(row => row.id === item.id)?.client_id ?? item.client_id })) }))
    setSelected(current => current.filter(id => !ids.includes(id)))
    setStatus(rows.length === 1 ? 'Oportunidade disponível no CRM.' : rows.length + ' oportunidades disponíveis no CRM.')
  }
  async function feedback(id: string, decision: Opportunity['decision'], reason?: string) {
    const saved = await perform('Salvando feedback…', () => api.patch<Pick<Opportunity, 'decision' | 'reason'>>(leadsPath + '/results/' + id + '/feedback', { decision, reason }))
    if (!saved) return
    updateItem(id, saved)
    if (decision === 'dismissed') setSelected(current => current.filter(key => key !== id))
  }
  async function draft(id: string) {
    const outreach = await perform('Preparando rascunhos…', () => api.post<NonNullable<Opportunity['outreach']>>(leadsPath + '/results/' + id + '/approach', {}))
    if (outreach) updateItem(id, { outreach })
  }
  function updateItem(id: string, changes: Partial<Opportunity>) {
    setResults(current => current && ({ ...current, items: current.items.map(item => item.id === id ? { ...item, ...changes } : item) }))
  }
  async function copy(value: string) {
    await perform('Copiando rascunho…', async () => { await navigator.clipboard.writeText(value); setStatus('Rascunho copiado.') })
  }
  async function approve(candidate: Candidate) {
    const row = await perform('Importando captura…', () => api.post<{ client_id: string }>(legacyPath + '/' + candidate.id + '/approve', {}))
    if (row) onClient(row.client_id)
  }

  return <div className="module-page lead-workspace">
    <header className="page-heading"><div><h1>Busca Lead</h1><p className="page-subtitle">Encontre empresas, avalie sinais comerciais e leve oportunidades ao CRM.</p></div></header>
    {availability.loading && !availability.data && !availability.error && <LoadingState/>}
    {availability.error && <ErrorState message={availability.error} retry={availability.reload}/>}
    {availability.data && <>
      <div className="lead-layout">
        <div className="lead-side">
          <section className="crm-panel lead-console" aria-label="Configuração da pesquisa">
            <header className="lead-console-heading">
              <h2>Critérios de busca</h2>
              <div className="lead-mode" role="group" aria-label="Modo de busca">
                <button type="button" aria-pressed={!smart} disabled={busy} onClick={() => field('mode', 'local')}><MapPin size={18} aria-hidden="true"/>Busca local</button>
                <button type="button" aria-pressed={smart} disabled={busy} onClick={() => field('mode', 'smart')}><Sparkles size={18} aria-hidden="true"/>Busca inteligente</button>
              </div>
            </header>
            <form className="crm-form lead-search" onSubmit={event => { event.preventDefault(); void search(form) }}>
              <fieldset disabled={busy}>
                <div className="lead-form-grid lead-essential">
                  <label>Nicho<input required maxLength={80} placeholder="Ex.: clínicas odontológicas" value={form.niche} onChange={event => field('niche', event.target.value)}/></label>
                  <label>Cidade<input required={!smart && !form.region} maxLength={80} placeholder="Ex.: Salto" value={form.city} onChange={event => field('city', event.target.value)}/></label>
                  <label>UF<input required={!smart} maxLength={2} placeholder="SP" value={form.state} onChange={event => field('state', event.target.value.toUpperCase())}/></label>
                  {smart && <label className="lead-wide">Serviço oferecido<input required maxLength={120} placeholder="Ex.: integração de agendamento" value={form.service} onChange={event => field('service', event.target.value)}/></label>}
                  {smart && !!models.data?.length && <label className="lead-wide">Modelos da calculadora<select value="" onChange={event => field('service', event.target.value)}>
                    <option value="">Selecionar serviço cadastrado</option>{models.data.map(({ id, model }) => <option key={id} value={model.name}>{model.name}</option>)}
                  </select></label>}
                </div>
                <details className="lead-options">
                  <summary>Filtros e critérios</summary>
                  <div className="lead-form-grid">
                    <label>Região de referência<input maxLength={120} placeholder="Ex.: Região Metropolitana de Campinas" value={form.region} onChange={event => field('region', event.target.value)}/></label>
                    {smart && <label>Nível<select value={form.level} onChange={event => {
                      const level = event.target.value as Criteria['level']
                      manualId.current = ''; setForm(current => ({ ...current, level, limit: levels[level] }))
                    }}><option value="quick">Rápida</option><option value="standard">Completa</option><option value="deep">Avançada</option></select></label>}
                    <label>Máximo de resultados<input type="number" required min={1} max={smart ? levels[form.level] : 20}
                      value={form.limit || ''} onChange={event => field('limit', Number(event.target.value))}/></label>
                    {smart && <>
                      <label>Produto ou solução<textarea rows={2} maxLength={600} value={form.product} onChange={event => field('product', event.target.value)}/></label>
                      <label>Perfil de cliente ideal<textarea rows={2} maxLength={600} value={form.profile} onChange={event => field('profile', event.target.value)}/></label>
                      <label>Necessidades a investigar<textarea rows={2} maxLength={600} value={form.needs} onChange={event => field('needs', event.target.value)}/></label>
                    </>}
                    <label className="lead-wide">Preferências e critérios de descarte<textarea rows={2} maxLength={600} value={form.preferences} onChange={event => field('preferences', event.target.value)}/></label>
                    {!smart && <><label className="lead-check"><input type="checkbox" checked={form.onlyContact} onChange={event => field('onlyContact', event.target.checked)}/>Com site ou telefone informado</label>
                      <label className="lead-check"><input type="checkbox" checked={form.newOnly} onChange={event => field('newOnly', event.target.checked)}/>Excluir empresas já encontradas</label></>}
                  </div>
                </details>
              </fieldset>
              <div className="lead-console-foot">
                <p className="lead-muted">{automated ? (smart ? 'Pesquisa web em fontes públicas, com dados cartográficos quando disponíveis' : 'Fonte da busca local: ' + availability.data.localSource) : 'Pesquisa automática indisponível. Você pode registrar empresas e fontes públicas.'}</p>
                <div className="lead-actions">
                  {working === searching && <button type="button" className="button button-secondary" onClick={() => active.current?.abort()}>Cancelar busca</button>}
                  <button type="button" className="button button-secondary" disabled={busy} aria-expanded={manualOpen} onClick={() => setManualOpen(open => !open)}><Plus size={16} aria-hidden="true"/>Registrar manualmente</button>
                  {automated && <button type="submit" className="button button-primary" disabled={busy}><Search size={16} aria-hidden="true"/>Pesquisar</button>}
                </div>
              </div>
            </form>
            {manualOpen && <ManualFields busy={busy} onSave={addManual}/>}
          </section>
          <div className="lead-announcements">
            {(working || status) && <p className="lead-muted" role="status">{searchProgress || working || status}</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
          <aside className="crm-panel lead-history">
            <header className="lead-section-header"><h2><HistoryIcon size={17} aria-hidden="true"/>Histórico</h2></header>
            {history.loading && !history.data && <LoadingState/>}
            {history.error && <ErrorState message={history.error} retry={history.reload}/>}
            {history.data?.length === 0 && <p className="lead-muted">Pesquisas e registros manuais aparecem aqui.</p>}
            <ul>{history.data?.map(run => <li key={run.id}><button type="button" aria-current={run.id === results?.id ? 'true' : undefined} disabled={busy} onClick={() => void openHistory(run)}>
              <span><strong>{run.criteria.niche}</strong><small>{localDate(run.created_at)} · {statuses[run.status]}</small></span><ArrowUpRight size={15} aria-hidden="true"/>
            </button></li>)}</ul>
          </aside>
        </div>
        <section className="crm-panel lead-results" aria-label="Oportunidades">
          <header className="lead-section-header">
            <div><h2>Oportunidades</h2>{results && <p>{results.criteria.niche} {locationName(results.criteria) && '· ' + locationName(results.criteria)} · {statuses[results.status]}</p>}</div>
            {!!selected.length && <button type="button" className="button button-primary" disabled={busy} onClick={() => void importItems(selected)}>Importar {selected.length}</button>}
          </header>
          {!results && <EmptyState title="Sua lista começa aqui" text="Pesquise uma região, registre uma oportunidade ou abra uma pesquisa anterior."/>}
          {results?.detail && <p className="lead-muted" role="status">{results.detail}</p>}
          {!!results?.items.length && <>
            <dl className="lead-result-summary" aria-label="Resumo da pesquisa">
              <div><dt>Encontradas</dt><dd>{results.items.length}</dd></div>
              <div><dt>Já no CRM</dt><dd>{imported}</dd></div>
              <div><dt>No filtro atual</dt><dd>{visible.length}</dd></div>
            </dl>
            <div className="lead-toolbar crm-form">
              <label>Filtrar por nome<input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Nome da empresa"/></label>
              <label>Mostrar<select value={view} onChange={event => { setView(event.target.value); setSelected([]) }}>
                <option value="all">Todas as ativas</option><option value="main">{results.criteria.mode === 'smart' ? 'Oportunidades qualificadas' : 'Lista principal'}</option>{results.criteria.mode === 'smart' && <option value="potential">Empresas potenciais</option>}<option value="favorites">Favoritas</option><option value="dismissed">Descartadas</option>
              </select></label>
              <label>Ordenar<select value={sort} onChange={event => setSort(event.target.value)}><option value="priority">Prioridade</option><option value="name">Nome</option></select></label>
            </div>
            {visible.some(eligible) && <label className="lead-check lead-select-all"><input type="checkbox" disabled={busy} checked={visible.filter(eligible).every(row => selected.includes(row.id))}
              onChange={event => setSelected(event.target.checked ? visible.filter(eligible).map(row => row.id) : [])}/>Selecionar oportunidades visíveis</label>}
          </>}
          {results && !visible.length && <EmptyState title="Nenhuma oportunidade nesta lista" text="Confira os filtros ou registre uma oportunidade com evidências."/>}
          {(results?.criteria.mode === 'smart' && view === 'all' ? [
            { label: 'Oportunidades qualificadas', items: visible.filter(isQualified) },
            { label: 'Empresas potenciais para prospecção', items: visible.filter(item => !isQualified(item)) },
          ] : [{ label: '', items: visible }]).filter(group => group.items.length).map(group => <div key={group.label}>
            {group.label && <h3 className="lead-group-title">{group.label}</h3>}
            <ul className="lead-result-list">{group.items.map(item => <LeadOpportunity key={item.id} item={item} checked={selected.includes(item.id)} busy={busy}
            allowApproach={availability.data?.approach === true}
            onSelect={() => setSelected(current => current.includes(item.id) ? current.filter(id => id !== item.id) : [...current, item.id])}
            onImport={() => void importItems([item.id])} onClient={item.client_id ? () => onClient(item.client_id!) : undefined}
            onGrowth={item.client_id && onGrowth ? () => onGrowth(item.client_id!,item.id) : undefined}
            onQuote={item.client_id && onQuote ? () => onQuote(item.id) : undefined}
            onFeedback={(decision, reason) => void feedback(item.id, decision, reason)} onApproach={() => void draft(item.id)} onCopy={value => void copy(value)}/>)}</ul></div>)}
          {results?.items.some(row => row.data.source === 'Geoapify' || row.data.source === 'OpenStreetMap') && <p className="lead-attribution">
            {results.items.some(row => row.data.source === 'Geoapify') && <><SourceLink url="https://www.geoapify.com/">Powered by Geoapify</SourceLink>{' · '}</>}
            <SourceLink url="https://www.openstreetmap.org/copyright">© contribuidores do OpenStreetMap · ODbL</SourceLink>
          </p>}
        </section>

      </div>
    </>}
    {!!candidates.data?.length && <section className="crm-panel lead-inbox"><details><summary>Capturas pendentes ({candidates.data.length})</summary>
      <ul>{candidates.data.map(row => <li key={row.id}><span><strong>{row.data.name}</strong><small>{row.source}</small></span>
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => void approve(row)}>Importar</button></li>)}</ul>
    </details></section>}
  </div>
}
