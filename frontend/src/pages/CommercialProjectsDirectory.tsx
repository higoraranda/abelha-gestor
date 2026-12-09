import { useRef, useState, type Ref } from 'react'
import { ArrowUpRight, CalendarDays, CircleCheck, Clock3, FolderKanban, ListChecks, Search, X } from 'lucide-react'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { commercialPath } from '@/lib/commercial'
import { civilDate, today } from '@/types/crm'
import './CommercialProjectsPage.css'

const projectPageSize = 12
const stateLabels = { planned: 'Planejamento', active: 'Em andamento', paused: 'Pausado', done: 'Concluído' }
type ProjectState = keyof typeof stateLabels

type ProjectSummary = {
  id: string
  name: string
  client_name: string | null
  status: ProjectState
  due_date: string | null
  completed_steps: number
  total_steps: number
  next_action: { id: string; title: string; due_date: string | null } | null
}

type ProjectPage = {
  items: ProjectSummary[]
  total: number
  summary: { active: number; total: number; completed_steps: number; total_steps: number; due_soon: number }
}

export function ProjectProgress({ completed, total, children }: {
  completed: number; total: number; children?: string
}) {
  const percent = total ? Math.round(completed * 100 / total) : 0
  return <div className="commercial-project-progress">
    <svg className="commercial-progress-ring" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="20" />
      <circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={percent + ' 100'} transform="rotate(-90 24 24)" />
      <text x="24" y="24" textAnchor="middle" dominantBaseline="central">{percent}%</text>
    </svg>
    <div>
      <strong>{completed} de {total} {total === 1 ? 'etapa concluída' : 'etapas concluídas'}</strong>
      {children && <span className="commercial-progress-caption">{children}</span>}
      <progress max={total || 1} value={completed} aria-label="Etapas concluídas" />
    </div>
  </div>
}

export function ProjectStatus({ status }: { status: ProjectState }) {
  return <span className="commercial-project-status" data-status={status}>{stateLabels[status]}</span>
}

function ProjectCard({ project, onOpen }: { project: ProjectSummary; onOpen: () => void }) {
  const { client_name: client, name, status, due_date: date, next_action: next } = project
  const initials = (client || name).trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  const overdue = status !== 'done' && Boolean(date && date.slice(0, 10) < today())
  return <article className="commercial-project-card" data-status={status}>
    <div className="commercial-project-card-top">
      <span className="commercial-project-initials" aria-hidden="true">{initials}</span>
      <span className="commercial-project-client">{client || 'Cliente não informado'}</span>
      <ProjectStatus status={status}/>
    </div>
    <h2><button type="button" className="commercial-project-open" onClick={onOpen}>{name}</button></h2>
    <ProjectProgress total={project.total_steps} completed={project.completed_steps}>
      {next ? 'Próxima etapa: ' + next.title : project.total_steps === 0 ? 'Nenhuma etapa cadastrada' :
        project.completed_steps === project.total_steps ? 'Checklist concluído' : 'Aguardando dependências'}
    </ProjectProgress>
    <footer className="commercial-project-card-footer">
      <span data-overdue={overdue || undefined}><CalendarDays size={16} aria-hidden="true"/>
        {date ? <time dateTime={date.slice(0, 10)}>{overdue ? 'Atrasada desde ' : 'Prazo em '}{civilDate(date)}</time> : 'Sem prazo pendente'}
      </span>
      <ArrowUpRight size={17} aria-hidden="true"/>
    </footer>
  </article>
}

export default function CommercialProjectsDirectory({ onOpenProject, onOpenTasks, onOpenProposals, headingRef }: {
  onOpenProject: (id: string) => void
  onOpenTasks: () => void
  onOpenProposals?: () => void
  headingRef?: Ref<HTMLHeadingElement>
}) {
  const [status, setStatus] = useState<ProjectState | ''>('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const searchInput = useRef<HTMLInputElement>(null)
  const params = new URLSearchParams({ page: String(page), limit: String(projectPageSize) })
  if (search.trim()) params.set('search', search.trim())
  if (status) params.set('status', status)
  const directory = useRemote<ProjectPage>(commercialPath + '/projects?' + params)
  const summary = directory.data?.summary
  const completion = summary?.total_steps ? Math.round(summary.completed_steps * 100 / summary.total_steps) + '%' : '0%'
  const metrics = [
    { label: 'Projetos ativos', value: summary?.active, Icon: FolderKanban },
    { label: 'Etapas concluídas', value: summary ? completion : undefined, Icon: CircleCheck },
    { label: 'Com prazo em até 14 dias', value: summary?.due_soon, Icon: Clock3 },
  ]

  return <section className="module-page commercial-projects" aria-label="Projetos comerciais">
    <header className="commercial-projects-heading">
      <div><h1 ref={headingRef} tabIndex={-1}>Projetos comerciais</h1><p className="page-subtitle">Acompanhe as entregas dos contratos formalizados.</p></div>
      <dl className="commercial-project-metrics">
        {metrics.map(({ label, value, Icon }) => <div key={label}>
          <span className="commercial-project-metric-icon" aria-hidden="true"><Icon size={18}/></span>
          <dt>{label}</dt><dd>{value ?? '—'}</dd>
        </div>)}
      </dl>
    </header>
    <div className="commercial-project-filters">
      <div className="commercial-project-tabs" role="group" aria-label="Situação dos projetos">
        <button type="button" aria-pressed={!status} onClick={() => { setStatus(''); setPage(1) }}>Todos</button>
        {(Object.keys(stateLabels) as ProjectState[]).map(value => <button type="button" key={value}
          aria-pressed={status === value} onClick={() => { setStatus(value); setPage(1) }}>{stateLabels[value]}</button>)}
      </div>
      <div className="commercial-project-search">
        <Search size={17} aria-hidden="true"/>
        <input ref={searchInput} aria-label="Buscar projetos" maxLength={120} placeholder="Buscar projeto ou cliente" value={search}
          onChange={event => { setSearch(event.target.value); setPage(1) }}/>
        {search && <button type="button" className="icon-button" aria-label="Limpar busca" onClick={() => {
          setSearch(''); setPage(1); searchInput.current?.focus()
        }}><X size={17} aria-hidden="true"/></button>}
      </div>
      <button type="button" className="button button-secondary" onClick={onOpenTasks}><ListChecks size={17} aria-hidden="true"/> Quadro de tarefas</button>
    </div>
    {directory.error ? <ErrorState message={directory.error} retry={directory.reload}/> :
      !directory.data ? <LoadingState/> :
      directory.data.items.length ? <div className="commercial-project-grid">
        {directory.data.items.map(project => <ProjectCard key={project.id} project={project} onOpen={() => onOpenProject(project.id)}/>)}
      </div> : <div className="commercial-project-panel">
        {search.trim() || status || page > 1
          ? <EmptyState title="Nenhum projeto nesta consulta" text="Ajuste os filtros ou volte à primeira página."/>
          : <EmptyState title="Nenhum projeto comercial" text="O projeto aparece aqui quando o contrato de uma proposta é formalizado.">
            {onOpenProposals && <button type="button" className="button button-secondary" onClick={onOpenProposals}>Ver propostas</button>}
          </EmptyState>}
      </div>}
    {directory.data && (page > 1 || directory.data.total > projectPageSize) && <div className="commercial-project-pagination">
      <button type="button" className="button button-secondary" disabled={page === 1} onClick={() => setPage(current => current - 1)}>Anterior</button>
      <span aria-live="polite">Página {page} de {Math.max(page, Math.ceil(directory.data.total / projectPageSize))}</span>
      <button type="button" className="button button-secondary" disabled={page * projectPageSize >= directory.data.total} onClick={() => setPage(current => current + 1)}>Próxima página</button>
    </div>}
  </section>
}

