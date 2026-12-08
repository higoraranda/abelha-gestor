import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Check, ClipboardList, FileText, FolderKanban, ListChecks, TriangleAlert, Wallet } from 'lucide-react'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { commercialPath, type CommercialSnapshot } from '@/lib/commercial'
import { civilDate, today } from '@/types/crm'
import { ProjectProgress, ProjectStatus } from './CommercialProjectsDirectory'
import './CommercialProjectsPage.css'

type Task = {
  id: string
  title: string
  description: string
  status: 'todo' | 'in_progress' | 'done'
  priority: 'high' | 'normal' | 'low' | null
  parent_id: string | null
  blocked: boolean
  blocker: string | null
  due_date: string | null
}
type ContractedProject = {
  id: string
  name: string
  description: string
  status: 'planned' | 'active' | 'paused' | 'done'
  client_id: string | null
  proposal_id: string
  snapshot: CommercialSnapshot
  tasks: Task[]
  next_action: Task | null
  formalized_at?: string
  milestones?: { id: string; title: string; acceptance: string; completed_at: string | null }[]
  activity?: { id: string; summary: string; created_at: string }[]
}

const timelineDate = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short',timeZone:'America/Sao_Paulo'})

function ProjectDate({value}: {value:string}) {
  return <time dateTime={value}>{timelineDate.format(new Date(value))}</time>
}

const taskLabels = { todo: 'A fazer', in_progress: 'Em andamento', done: 'Concluída' }

function TaskRow({ task, canManage, hasOpenChildren, busy, onToggle }: {
  task: Task; canManage: boolean; hasOpenChildren: boolean; busy: boolean; onToggle: () => void
}) {
  const done = task.status === 'done'
  const blocker = task.blocked ? (task.blocker ? 'Aguarda ' + task.blocker : 'Aguarda outra tarefa') :
    hasOpenChildren ? 'Aguarda a conclusão das subtarefas' : ''
  const overdue = !done && Boolean(task.due_date && task.due_date.slice(0, 10) < today())
  return <li className="commercial-project-task" data-subtask={Boolean(task.parent_id) || undefined} data-done={done || undefined}>
    {canManage
      ? <input type="checkbox" checked={done} disabled={busy || (!done && Boolean(blocker))}
        aria-label={done ? 'Reabrir ' + task.title : 'Concluir ' + task.title} onChange={onToggle}/>
      : <span className="commercial-project-task-check" aria-hidden="true">{done && <Check size={14}/>}</span>}
    <div>
      <strong>{task.title}</strong>
      {blocker && !done && <small className="commercial-task-blocker"><TriangleAlert size={14} aria-hidden="true"/>{blocker}</small>}
      {task.priority === 'high' && <small>Prioridade alta</small>}
    </div>
    <div className="commercial-project-task-meta">
      {task.due_date && <time data-overdue={overdue || undefined} dateTime={task.due_date.slice(0, 10)}>{civilDate(task.due_date)}</time>}
      <span className="commercial-task-status">{taskLabels[task.status] || task.status}</span>
    </div>
  </li>
}

export default function CommercialProjectPage({ id, onProposal, onProject, onTasks, onDirectory, onFinance, canManageTasks = false }: {
  id: string
  onProposal: (id?: string) => void
  onProject?: () => void
  onTasks?: (taskId?: string) => void
  onDirectory?: () => void
  onFinance?: (clientId: string) => void
  canManageTasks?: boolean
}) {
  const detail = useRemote<ContractedProject>(commercialPath + '/projects/' + id)
  const updating = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const project = detail.data
  if (detail.error) return <ErrorState message={detail.error} retry={detail.reload}/>
  if (!project) return <LoadingState/>

  const completed = project.tasks.filter(task => task.status === 'done').length
  const total = project.tasks.length
  const started = completed > 0 || project.tasks.some(task => task.status === 'in_progress')
  const status = project.status === 'done' || (total > 0 && completed === total) ? 'done' :
    project.status === 'paused' ? 'paused' : project.status === 'active' || started ? 'active' : 'planned'
  const incompleteParents = new Set(project.tasks.filter(task => task.status !== 'done' && task.parent_id).map(task => task.parent_id))
  const next = project.next_action
  const openTasks = project.tasks.filter(task => task.status !== 'done')
  const earliestDue = openTasks.reduce<string | null>((earliest, task) => {
    if (!task.due_date || (earliest && earliest <= task.due_date)) return earliest
    return task.due_date
  }, null)
  const clientId = project.client_id
  const proposalId = project.proposal_id
  const busy = pending || detail.loading

  async function toggle(task: Task) {
    if (updating.current || busy) return
    updating.current = true
    setPending(true)
    setError('')
    setFeedback('')
    try {
      const reopen = task.status === 'done'
      await api.patch('/api/v1/crm/tasks/' + task.id, { status: reopen ? 'reopen' : 'done' })
      setFeedback(task.title + (reopen ? ' reaberta.' : ' concluída.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível atualizar a tarefa.')
    } finally {
      updating.current = false
      setPending(false)
    }
  }

  return <section className="module-page commercial-project-detail" aria-label="Detalhe do projeto comercial">
    <button type="button" className="button button-secondary commercial-project-back" onClick={onDirectory ?? (() => onProposal(proposalId))}>
      <ArrowLeft size={17} aria-hidden="true"/> {onDirectory ? 'Voltar aos projetos' : 'Voltar à proposta'}
    </button>
    <header className="commercial-project-detail-heading">
      <div>
        <p className="commercial-project-detail-client">{project.snapshot.client_name}</p>
        <h1>{project.name}</h1>
        <div className="commercial-project-detail-meta">
          <ProjectStatus status={status}/>
          {earliestDue && <span data-overdue={earliestDue.slice(0, 10) < today() || undefined}><CalendarDays size={16} aria-hidden="true"/>
            Menor prazo aberto <time dateTime={earliestDue.slice(0, 10)}>{civilDate(earliestDue)}</time>
          </span>}
        </div>
      </div>
      {onTasks && <button type="button" className="button button-primary" onClick={() => onTasks()}>
        <ListChecks size={17} aria-hidden="true"/> Abrir quadro de tarefas
      </button>}
    </header>
    <div className="commercial-project-detail-grid">
      <section className="commercial-project-panel commercial-project-checklist" aria-label="Checklist de entregas" aria-busy={busy}>
        <div className="commercial-project-panel-header">
          <h2><ClipboardList size={19} aria-hidden="true"/> Checklist de entregas</h2>
          <span>{completed}/{total}</span>
        </div>
        <p className="board-feedback" role="status">{pending ? 'Salvando tarefa…' : feedback}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {project.tasks.length ? <ul className="commercial-project-task-list">
          {project.tasks.map(task => <TaskRow key={task.id} task={task} busy={busy} canManage={canManageTasks}
            hasOpenChildren={incompleteParents.has(task.id)} onToggle={() => void toggle(task)}/>)}
        </ul> : <EmptyState title="Nenhuma tarefa no projeto" text="As entregas adicionadas ao quadro aparecem aqui."/>}
      </section>
      <aside className="commercial-project-aside">
        <section className="commercial-project-panel commercial-project-next" aria-label="Próximos passos" data-status={status}>
          <h2>Próximos passos</h2>
          <ProjectProgress total={total} completed={completed}/>
          {next ? <div className="commercial-project-next-action">
            <strong>{next.title}</strong>
            {next.description && <p>{next.description}</p>}
            {next.due_date && <span data-overdue={next.due_date.slice(0, 10) < today() || undefined}><CalendarDays size={16} aria-hidden="true"/>
              <time dateTime={next.due_date.slice(0, 10)}>{civilDate(next.due_date)}</time>
            </span>}
            {onTasks && <button type="button" className="button button-secondary" onClick={() => onTasks(next.id)}>Ver tarefa no quadro <ArrowRight size={16} aria-hidden="true"/></button>}
          </div> : <p className="page-subtitle">{!total ? 'Nenhuma etapa cadastrada.' :
            completed === total ? 'Todas as etapas estão concluídas.' : 'As etapas abertas aguardam dependências.'}</p>}
        </section>
        <section className="commercial-project-panel commercial-project-links" aria-label="Registros vinculados">
          <h2>Registros vinculados</h2>
          <button type="button" className="button button-secondary" onClick={() => onProposal(proposalId)}><FileText size={16} aria-hidden="true"/> Proposta e contrato <ArrowUpRight size={15} aria-hidden="true"/></button>
          {onFinance && clientId && <button type="button" className="button button-secondary" onClick={() => onFinance(clientId)}><Wallet size={16} aria-hidden="true"/> Financeiro do cliente <ArrowUpRight size={15} aria-hidden="true"/></button>}
          {onProject && <button type="button" className="button button-secondary" onClick={onProject}><FolderKanban size={16} aria-hidden="true"/> Acompanhamento do projeto <ArrowUpRight size={15} aria-hidden="true"/></button>}
        </section>
      </aside>
    </div>
    <div className="commercial-project-overview">
      <details className="commercial-project-panel commercial-project-scope">
        <summary>Marcos do projeto</summary>
        {project.milestones?.length ? <ul>{project.milestones.map(milestone => <li key={milestone.id}>
          <strong>{milestone.title}</strong><span>{milestone.completed_at ? 'Concluído' : 'Pendente'}</span><p>{milestone.acceptance}</p>
        </li>)}</ul> : <p>Nenhum marco registrado.</p>}
      </details>
      <details className="commercial-project-panel commercial-project-scope">
        <summary>Histórico do projeto</summary>
        {project.formalized_at || project.activity?.length ? <ul>
          {project.activity?.map(event => <li key={event.id}><strong>{event.summary}</strong><ProjectDate value={event.created_at}/></li>)}
          {project.formalized_at && <li><strong>Contrato formalizado</strong><ProjectDate value={project.formalized_at}/></li>}
        </ul> : <p>Nenhuma atividade registrada.</p>}
      </details>
    </div>
    {project.description && <details className="commercial-project-panel commercial-project-scope">
      <summary>Escopo contratado</summary><p>{project.description}</p>
    </details>}
  </section>
}
