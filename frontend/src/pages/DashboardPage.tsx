import { useState, type ReactNode } from 'react'
import { ArrowUpRight, CheckSquare, ChevronRight, CircleDollarSign, FolderKanban, TrendingUp, Users, Wallet, Waypoints, type LucideIcon } from 'lucide-react'
import { useRemote } from '@/hooks/useRemote'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import { civilDate, money, OPEN_STAGES, STAGE_LABELS, today, type OpportunityPage, type TaskPage } from '@/types/crm'
import { agendaDate, agendaTime } from '@/lib/time'
import type { Client, FinanceSummary, Reminder } from '@/types'
import './DashboardPage.css'

interface Props {
  name?: string
  onOpenClients: (id?: string) => void
  onOpenFinance: () => void
  onOpenReminders: (id?: string) => void
  onOpenPipeline?: (id?: string) => void
  onOpenTasks?: (id?: string) => void
  onOpenProjects?: () => void
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })

function Panel({ id, title, action, onAction, className = '', children }: {
  id: string; title: string; action?: string; onAction?: () => void; className?: string; children: ReactNode
}) {
  return <section className={'crm-panel overview-panel ' + className} aria-labelledby={id}>
    <header>
      <h2 id={id}>{title}</h2>
      {onAction && <button type="button" className="text-button" onClick={onAction}>{action} <ArrowUpRight size={14} aria-hidden="true" /></button>}
    </header>
    {children}
  </section>
}

function Metric({ label, value, note, icon: Icon }: { label: string; value: string | number; note: string; icon: LucideIcon }) {
  return <article className="overview-metric">
    <span className="overview-metric-icon"><Icon size={17} aria-hidden="true" /></span>
    <div><span>{label}</span><strong>{value}</strong><small>{note}</small></div>
  </article>
}

function Revenue({ monthly }: Pick<FinanceSummary, 'monthly'>) {
  const [months, setMonths] = useState<3 | 6>(6)
  const visible = monthly.slice(-months)
  const received = visible.reduce((total, month) => total + month.received, 0)
  const expensesAvailable = visible.every(month => month.expenses !== undefined)
  const max = Math.max(1, ...visible.flatMap(month => [month.received, month.projected, month.expenses ?? 0]))
  return <>
    <div className="overview-revenue-total">
      <div><strong>{money(received)}</strong><span>Recebido no período exibido</span></div>
      <div className="crm-tabs" role="group" aria-label="Período do fluxo">
        <button type="button" aria-pressed={months === 3} onClick={() => setMonths(3)}>3 meses</button>
        <button type="button" aria-pressed={months === 6} onClick={() => setMonths(6)}>6 meses</button>
      </div>
    </div>
    {visible.some(month => month.received > 0 || month.projected > 0 || (month.expenses ?? 0) > 0) ? <>
      <ul className="overview-legend">
        <li data-series="received">Recebimentos</li><li data-series="projected">Cobranças por vencimento</li>
        {expensesAvailable && <li data-series="expenses">Despesas pagas</li>}
      </ul>
      <div className="overview-chart" style={{ gridTemplateColumns: 'repeat(' + visible.length + ', minmax(0, 1fr))' }}>
        {visible.map(month => <div key={month.month} className="overview-chart-month">
          <div className="overview-chart-columns" aria-hidden="true">
            <i data-series="received" style={{ height: month.received / max * 100 + '%' }} />
            <i data-series="projected" style={{ height: month.projected / max * 100 + '%' }} />
            {expensesAvailable && <i data-series="expenses" style={{ height: (month.expenses ?? 0) / max * 100 + '%' }} />}
          </div>
          <time dateTime={month.month.slice(0, 7)}>{monthFormatter.format(new Date(month.month)).replace('.', '')}</time>
          <span className="sr-only">{money(month.received)} recebido, {money(month.projected)} em cobranças{expensesAvailable && ', ' + money(month.expenses ?? 0) + ' em despesas pagas'}</span>
        </div>)}
      </div>
    </> : <p className="overview-empty">Nenhuma movimentação registrada no período.</p>}
  </>
}

function QueueItem({ title, context, onClick }: { title: string; context?: string | null; onClick: () => void }) {
  return <li><button type="button" className="overview-queue-item" onClick={onClick}>
    <span><strong>{title}</strong>{context && <small>{context}</small>}</span><ChevronRight size={16} aria-hidden="true" />
  </button></li>
}

export default function DashboardPage({ name, onOpenClients, onOpenFinance, onOpenReminders, onOpenPipeline, onOpenTasks, onOpenProjects }: Props) {
  const overview = useRemote<{ clients_count: number; new_clients: number }>('/api/v1/crm/overview')
  const finance = useRemote<FinanceSummary>('/api/v1/finance/summary')
  const clients = useRemote<Client[]>('/api/v1/clients?limit=4')
  const reminders = useRemote<Reminder[]>('/api/v1/reminders')
  const pipeline = useRemote<OpportunityPage>(onOpenPipeline ? '/api/v1/crm/opportunities?scope=open&dashboard=true&limit=1' : null)
  const tasks = useRemote<TaskPage>(onOpenTasks ? '/api/v1/crm/tasks?scope=pending&limit=4' : null)
  const projects = useRemote<{ summary: { active: number } }>(onOpenProjects ? '/api/v1/commercial/projects?limit=1' : null)
  const day = today()
  const pending = (reminders.data ?? []).filter(reminder => !reminder.completed && agendaDate(reminder.dueAt) >= day)
  const todayCount = pending.filter(reminder => agendaDate(reminder.dueAt) === day).length
  const forecast = finance.data?.monthly.find(month => month.month.slice(0, 7) === day.slice(0, 7))?.projected
  const summary = pipeline.data?.summary
  const conversion = summary?.conversion
  const closed = conversion ? conversion.won + conversion.lost : 0
  const mix = OPEN_STAGES.map(stage => ({ stage, ...summary?.stages?.[stage] }))
  const f = finance.data

  return <div className="dashboard-page overview-v202">
    <header className="page-heading"><div><h1>Visão geral</h1>{name && <p className="page-subtitle">Olá, {name}.</p>}</div></header>
    <section className="overview-metrics" aria-label="Indicadores comerciais">
      <Metric label="Recebido no mês" value={f ? money(f.receivedMonth) : '—'} note="Pela data da baixa" icon={Wallet} />
      <Metric label="A receber" value={f ? money(f.openAmount + f.overdueAmount) : '—'} note={f ? money(f.overdueAmount) + ' em atraso' : 'Cobranças em aberto'} icon={CircleDollarSign} />
      <Metric label="Previsto no mês" value={forecast === undefined ? '—' : money(forecast)} note="Cobranças pelo vencimento" icon={TrendingUp} />
      {onOpenPipeline
        ? <Metric label="Oportunidades abertas" value={summary?.open_count ?? '—'} note={summary ? money(summary.open_value) + ' em negociação' : 'Pipeline'} icon={Waypoints} />
        : <Metric label="Carteira" value={overview.data?.clients_count ?? '—'} note={overview.data ? overview.data.new_clients + ' neste mês' : 'Clientes e prospects'} icon={Users} />}
    </section>

    <div className="overview-grid">
      <Panel id="overview-revenue" title="Evolução financeira" action="Ver financeiro" onAction={onOpenFinance} className="overview-revenue">
        {finance.error ? <ErrorState message={finance.error} retry={finance.reload} /> : finance.loading ? <LoadingState /> : f && <Revenue monthly={f.monthly} />}
      </Panel>

      {onOpenPipeline && <Panel id="overview-upcoming" title="Próximos fechamentos" action="Ver pipeline" onAction={() => onOpenPipeline()}>
        {pipeline.error ? <ErrorState message={pipeline.error} retry={pipeline.reload} /> : pipeline.loading ? <LoadingState /> :
          summary?.upcoming?.length ? <ul className="overview-deals">
            {summary.upcoming.map(deal => <li key={deal.id}>
              <button type="button" data-stage={deal.stage} onClick={() => onOpenPipeline(deal.id)}>
                <small>{civilDate(deal.expected_close)} · {STAGE_LABELS[deal.stage]}</small>
                <strong>{deal.title}</strong><span>{deal.client_name}</span><b>{money(deal.amount)}</b>
              </button>
            </li>)}
          </ul> : <p className="overview-empty">Nenhuma oportunidade aberta com fechamento futuro.</p>}
      </Panel>}

      {onOpenPipeline && <Panel id="overview-pipeline" title="Pipeline e conversão" className="overview-stage">
        {pipeline.error ? <ErrorState message={pipeline.error} retry={pipeline.reload} /> : pipeline.loading ? <LoadingState /> : summary && <>
          <div className="overview-conversion">
            <dl><dt>Conversão do mês</dt><dd>{closed && conversion ? new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(conversion.won / closed) : '—'}</dd>
              <dd className="overview-conversion-note">{closed && conversion ? conversion.won + (conversion.won === 1 ? ' ganha de ' : ' ganhas de ') + closed + (closed === 1 ? ' encerrada' : ' encerradas') : 'Sem negócios encerrados no mês'}</dd></dl>
            <dl><dt>Previsão ponderada</dt><dd>{money(summary.weighted_value)}</dd><dd className="overview-conversion-note">Valor × probabilidade da etapa</dd></dl>
          </div>
          <div className="overview-stage-bars" aria-hidden="true">{mix.filter(item => !!item.count).map(item =>
            <i key={item.stage} data-stage={item.stage} style={{ flexGrow: item.count }} />)}</div>
          <ul className="overview-stage-list">{mix.map(item => <li key={item.stage} data-stage={item.stage}>
            <span>{STAGE_LABELS[item.stage]}</span><span>{item.count ?? 0}</span><strong>{money(item.value ?? 0)}</strong>
          </li>)}</ul>
        </>}
      </Panel>}

      <Panel id="overview-agenda" title="Agenda" action="Ver agenda" onAction={() => onOpenReminders()}>
        {reminders.error ? <ErrorState message={reminders.error} retry={reminders.reload} /> : reminders.loading ? <LoadingState /> :
          pending.length ? <><p className="overview-queue-caption">{todayCount} hoje</p><ul className="overview-queue">
            {pending.slice(0, 4).map(reminder => <QueueItem key={reminder.id} title={reminder.title}
              context={(agendaDate(reminder.dueAt) === day ? 'Hoje' : civilDate(agendaDate(reminder.dueAt))) + ' · ' + agendaTime(reminder.dueAt)}
              onClick={() => onOpenReminders(reminder.id)} />)}
          </ul></> : <p className="overview-empty">Nenhum compromisso pendente de hoje em diante.</p>}
      </Panel>

      {onOpenTasks && <Panel id="overview-tasks" title="Execução" action="Ver tarefas" onAction={() => onOpenTasks()}>
        <div className="overview-execution">
          <span><CheckSquare size={16} aria-hidden="true" /><strong>{tasks.data?.total ?? '—'}</strong> pendentes</span>
          {onOpenProjects && <button type="button" className="text-button" onClick={onOpenProjects}><FolderKanban size={16} aria-hidden="true" />
            {projects.data?.summary.active ?? '—'} projetos ativos <ArrowUpRight size={14} aria-hidden="true" /></button>}
        </div>
        {projects.error && <p className="overview-queue-caption">Projetos indisponíveis. <button type="button" className="text-button" onClick={projects.reload}>Tentar novamente</button></p>}
        {tasks.error ? <ErrorState message={tasks.error} retry={tasks.reload} /> : tasks.loading ? <LoadingState /> :
          tasks.data?.items.length ? <ul className="overview-queue">
            {tasks.data.items.map(task => <QueueItem key={task.id} title={task.title}
              context={(task.blocked ? 'Bloqueada · ' : '') + civilDate(task.due_date)} onClick={() => onOpenTasks(task.id)} />)}
          </ul> : <p className="overview-empty">Nenhuma tarefa pendente.</p>}
      </Panel>}

      <Panel id="overview-clients" title="Clientes recentes" action="Ver carteira" onAction={() => onOpenClients()}>
        {overview.error && <ErrorState message={overview.error} retry={overview.reload} />}
        {clients.error ? <ErrorState message={clients.error} retry={clients.reload} /> : clients.loading ? <LoadingState /> :
          clients.data?.length ? <ul className="overview-queue">
            {clients.data.map(client => <QueueItem key={client.id} title={client.name || 'Cliente sem nome'} context={client.activeService}
              onClick={() => onOpenClients(client.id)} />)}
          </ul> : <p className="overview-empty">Nenhum cliente cadastrado.</p>}
      </Panel>
    </div>
  </div>
}
