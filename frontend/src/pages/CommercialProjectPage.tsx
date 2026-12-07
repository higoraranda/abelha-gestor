import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import { commercialPath, type CommercialSnapshot } from '@/lib/commercial'
import { useRemote } from '@/hooks/useRemote'
import './CommercialProposalsPage.css'

type Task = {
  id: string
  title: string
  description: string
  status: string
  priority: string
  parent_id: string | null
  blocked: boolean
  blocker: string | null
}
type ContractedProject = {
  id: string
  name: string
  description: string
  proposal_id: string
  snapshot: CommercialSnapshot
  tasks: Task[]
  next_action: Task | null
}
const taskStates: Record<string, string> = {
  todo: 'A fazer', pending: 'A fazer', planned: 'Planejada', in_progress: 'Em andamento', review: 'Em revisão', done: 'Concluída',
}

export default function CommercialProjectPage({ id, onProposal, onProject, onTasks }: {
  id: string; onProposal: (id?: string) => void; onProject?: () => void; onTasks?: () => void
}) {
  const path = commercialPath + '/projects/' + id
  const detail = useRemote<ContractedProject>(path)
  const project = detail.data
  if (detail.error) return <ErrorState message={detail.error} retry={detail.reload} />
  if (!project) return <LoadingState />
  return <section className="commercial-admin">
    <button type="button" className="button button-secondary commercial-self-start" onClick={() => onProposal(project.proposal_id)}><ArrowLeft size={16} aria-hidden="true" /> Voltar à proposta</button>
    <header className="commercial-admin-header">
      <div><p className="commercial-kicker">{project.snapshot.client_name}</p><h1>{project.name}</h1><p>Planejamento inicial da contratação</p></div>
      <div className="commercial-actions">
        {onTasks&&<button type="button" className="button button-secondary" onClick={onTasks}>Abrir quadro de tarefas</button>}
        {onProject&&<button type="button" className="button button-secondary" onClick={onProject}>Abrir projeto <ArrowUpRight size={16} aria-hidden="true" /></button>}
      </div>
    </header>
    <section className="commercial-panel commercial-next">
      <h2>Próxima ação</h2>
      {project.next_action ? <><strong>{project.next_action.title}</strong><p>{project.next_action.description}</p></> :
        <p>{project.tasks.some(task => task.status !== 'done') ? 'Há tarefas aguardando dependências.' : 'As tarefas do planejamento estão concluídas.'}</p>}
    </section>
    <section className="commercial-panel">
      <h2>Tarefas e dependências</h2>
      <ul className="commercial-plan">{[...project.tasks].map(task => <li key={task.id} data-subtask={task.parent_id || undefined}>
        <strong>{task.title}</strong>
        <span>{taskStates[task.status] || task.status} {task.priority === 'high' ? '· Prioridade alta' : ''}</span>
        {task.blocked && task.blocker && <span>Aguarda: {task.blocker}</span>}
      </li>)}</ul>
    </section>
  </section>
}
