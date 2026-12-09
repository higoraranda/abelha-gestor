import { useId, useState, type ReactNode } from 'react'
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

function Panel({ id, title, action, onAction, controls, className = '', children }: {
  id: string; title: string; action?: string; onAction?: () => void; controls?: ReactNode; className?: string; children: ReactNode
}) {
  return <section className={'crm-panel overview-panel ' + className} aria-labelledby={id}>
    <header>
      <h2 id={id}>{title}</h2>
      {(controls || onAction) && <div className="overview-panel-actions">
        {controls}
        {onAction && <button type="button" className="text-button" aria-label={action} onClick={onAction}><span>{action}</span> <ArrowUpRight size={14} aria-hidden="true" /></button>}
      </div>}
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

const compactMoney = new Intl.NumberFormat('pt-BR', {
  style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1,
})
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
type Point = [x: number, y: number]

function curve(points: Point[]) {
  return points.map(([x, y], index) => {
    if (!index) return 'M ' + x + ' ' + y
    const [previousX, previousY] = points[index - 1]
    const middle = (previousX + x) / 2
    return ['C', middle, previousY, middle, y, x, y].join(' ')
  }).join(' ')
}

function Revenue({ monthly, months }: Pick<FinanceSummary, 'monthly'> & { months: 3 | 6 }) {
  const fillId = useId()
  const visible = monthly.slice(-months)
  const received = visible.reduce((total, month) => total + month.received, 0)
  const expensesAvailable = visible.every(month => month.expenses !== undefined)
  const highest = Math.max(1, ...visible.flatMap(month => [month.received, month.projected, month.expenses ?? 0]))
  const magnitude = 10 ** Math.floor(Math.log10(highest / 3))
  const step = Math.ceil(highest / 3 / magnitude) * magnitude
  const max = step * 3
  const series = expensesAvailable ? (['received', 'projected', 'expenses'] as const) : (['received', 'projected'] as const)
  const yPosition = (value: number) => 174 - value / max * 168
  const points = (key: typeof series[number]): Point[] => visible.map((month, index) =>
    [visible.length === 1 ? 300 : 7 + index * 586 / (visible.length - 1), yPosition(month[key] ?? 0)])
  const hasMovement = visible.some(month => month.received > 0 || month.projected > 0 || (month.expenses ?? 0) > 0)

  return <>
    {hasMovement ? <>
      <div className="overview-revenue-total"><strong>{money(received)}</strong><span>Recebido no período exibido</span></div>
      <ul className="overview-legend">
        <li data-series="received">Recebimentos</li><li data-series="projected">Cobranças por vencimento</li>
        {expensesAvailable && <li data-series="expenses">Despesas pagas</li>}
      </ul>
      <figure className="overview-plot">
        <div className="overview-plot-axis" aria-hidden="true">
          {[max, step * 2, step, 0].map(value => <span key={value}>{compactMoney.format(value)}</span>)}
        </div>
        <div className="overview-trend">
          <svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
                <stop offset="0%" stopColor="var(--accent-yellow)" stopOpacity=".23"/>
                <stop offset="100%" stopColor="var(--accent-yellow)" stopOpacity="0"/>
              </linearGradient>
            </defs>
            {[max, step * 2, step, 0].map(value => <line key={value} x1="0" y1={yPosition(value)} x2="600" y2={yPosition(value)}/>)}
            {series.map(key => {
              const coordinates = points(key)
              const line = curve(coordinates)
              const first = coordinates[0]
              const last = coordinates.at(-1)
              const area = key === 'received' && coordinates.length > 1 && last
                ? line + ' L ' + last[0] + ' 174 L ' + first[0] + ' 174 Z'
                : null
              return <g key={key} data-series={key}>
                {area && <path d={area} fill={'url(#' + fillId + ')'} />}
                <path className="overview-trend-line" d={line} vectorEffect="non-scaling-stroke"/>
                {coordinates.length === 1 && coordinates.map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="3"/>)}
              </g>
            })}
          </svg>
          <ol className="overview-trend-labels" aria-label="Movimentação mensal em reais">
            {visible.map(month => <li key={month.month}>
              <time dateTime={month.month.slice(0, 7)}>{monthFormatter.format(new Date(month.month)).replace('.', '')}</time>
              <span className="sr-only">{money(month.received)} recebido, {money(month.projected)} em cobranças{expensesAvailable && ', ' + money(month.expenses ?? 0) + ' em despesas pagas'}</span>
            </li>)}
          </ol>
        </div>
      </figure>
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
  const [months, setMonths] = useState<3 | 6>(6)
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
    <header className="overview-heading">
      <div className="page-heading"><div><h1>Visão geral</h1>{name && <p className="page-subtitle">Olá, {name}.</p>}</div></div>
      <section className="overview-metrics" aria-label="Indicadores comerciais">
        <Metric label="Recebido no mês" value={f ? money(f.receivedMonth) : '—'} note="Pela data da baixa" icon={Wallet} />
        <Metric label="A receber" value={f ? money(f.openAmount + f.overdueAmount) : '—'} note={f ? money(f.overdueAmount) + ' em atraso' : 'Cobranças em aberto'} icon={CircleDollarSign} />
        <Metric label="Previsto no mês" value={forecast === undefined ? '—' : money(forecast)} note="Cobranças pelo vencimento" icon={TrendingUp} />
        {onOpenPipeline
          ? <Metric label="Oportunidades abertas" value={summary?.open_count ?? '—'} note={summary ? money(summary.open_value) + ' em negociação' : 'Pipeline'} icon={Waypoints} />
          : <Metric label="Carteira" value={overview.data?.clients_count ?? '—'} note={overview.data ? overview.data.new_clients + ' neste mês' : 'Clientes e prospects'} icon={Users} />}
      </section>
    </header>

    <div className="overview-grid">
      <Panel id="overview-revenue" title="Evolução financeira" action="Ver financeiro" onAction={onOpenFinance} className="overview-revenue"
        controls={f?.monthly.some(month => month.received || month.projected || month.expenses) && <div className="overview-period" role="group" aria-label="Período do fluxo">
          <button type="button" aria-pressed={months === 3} onClick={() => setMonths(3)}>3 meses</button>
          <button type="button" aria-pressed={months === 6} onClick={() => setMonths(6)}>6 meses</button>
        </div>}>
        {finance.error ? <ErrorState message={finance.error} retry={finance.reload} /> : finance.loading ? <LoadingState /> : f && <Revenue monthly={f.monthly} months={months} />}
      </Panel>
      <div className="overview-stack overview-side">
        {onOpenPipeline && <Panel id="overview-upcoming" title="Próximos fechamentos" action="Ver pipeline" onAction={() => onOpenPipeline()} className="overview-upcoming">
          {pipeline.error ? <ErrorState message={pipeline.error} retry={pipeline.reload} /> : pipeline.loading ? <LoadingState /> :
            summary?.upcoming?.length ? <ul className="overview-deals">
              {summary.upcoming.map(deal => <li key={deal.id}>
                <button type="button" data-stage={deal.stage} onClick={() => onOpenPipeline(deal.id)}>
                  <small>{civilDate(deal.expected_close)} · {STAGE_LABELS[deal.stage]}</small>
                  <strong>{deal.title}</strong><span>{deal.client_name}</span><b>{money(deal.amount)}</b><ArrowUpRight className="overview-deal-link" size={16} aria-hidden="true" />
                </button>
              </li>)}
            </ul> : <p className="overview-empty">Nenhuma oportunidade aberta com fechamento futuro.</p>}
        </Panel>}

        <Panel id="overview-agenda" title="Agenda" action="Ver agenda" onAction={() => onOpenReminders()} className="overview-agenda">
          {reminders.error ? <ErrorState message={reminders.error} retry={reminders.reload} /> : reminders.loading ? <LoadingState /> :
            pending.length ? <><p className="overview-queue-caption">{todayCount} hoje</p><ul className="overview-queue">
              {pending.slice(0, 4).map(reminder => <QueueItem key={reminder.id} title={reminder.title}
                context={(agendaDate(reminder.dueAt) === day ? 'Hoje' : civilDate(agendaDate(reminder.dueAt))) + ' · ' + agendaTime(reminder.dueAt)}
                onClick={() => onOpenReminders(reminder.id)} />)}
            </ul></> : <p className="overview-empty">Nenhum compromisso pendente de hoje em diante.</p>}
        </Panel>

        <Panel id="overview-clients" title="Clientes recentes" action="Ver carteira" onAction={() => onOpenClients()}>
          {overview.error && <ErrorState message={overview.error} retry={overview.reload} />}
          {clients.error ? <ErrorState message={clients.error} retry={clients.reload} /> : clients.loading ? <LoadingState /> :
            clients.data?.length ? <ul className="overview-queue">
              {clients.data.map(client => <QueueItem key={client.id} title={client.name || 'Cliente sem nome'} context={client.activeService}
                onClick={() => onOpenClients(client.id)} />)}
            </ul> : <p className="overview-empty">Nenhum cliente cadastrado.</p>}
        </Panel>
      </div>
      <div className="overview-stack overview-analysis">
        {onOpenPipeline && <div className="overview-analytics">
          <Panel id="overview-pipeline" title="Pipeline e conversão" className="overview-conversion-card">
            {pipeline.error ? <ErrorState message={pipeline.error} retry={pipeline.reload} /> : pipeline.loading ? <LoadingState /> : summary && <>
              {closed > 0 && conversion ? <>
                <div className="overview-ring">
                  <svg viewBox="0 0 44 44" aria-hidden="true">
                    <circle className="overview-ring-track" cx="22" cy="22" r="18"/>
                    <circle className="overview-ring-value" cx="22" cy="22" r="18" pathLength="100"
                      strokeDasharray={conversion.won / closed * 100 + ' 100'}/>
                  </svg>
                  <strong>{percent.format(conversion.won / closed)}</strong>
                </div>
                <p className="overview-ring-caption">{conversion.won} de {closed} encerradas</p>
              </> : <p className="overview-empty">Sem negócios encerrados neste mês.</p>}
              <dl className="overview-weighted"><dt>Previsão ponderada</dt><dd>{money(summary.weighted_value)}</dd></dl>
            </>}
          </Panel>
          <Panel id="overview-mix" title="Distribuição por etapa" action="Ver etapas" onAction={() => onOpenPipeline()} className="overview-mix-card">
            {pipeline.loading ? <LoadingState /> : summary?.open_count ? <>
              <div className="overview-mix-total"><strong>{money(summary.open_value)}</strong><span>{summary.open_count} {summary.open_count === 1 ? 'oportunidade aberta' : 'oportunidades abertas'}</span></div>
              <div className="overview-stage-bars" aria-hidden="true">{mix.filter(item => !!item.count).map(item =>
                <i key={item.stage} data-stage={item.stage} style={{ flexGrow: item.count }} />)}</div>
              <ul className="overview-stage-list">{mix.map(item => <li key={item.stage} data-stage={item.stage}>
                <span>{STAGE_LABELS[item.stage]}</span><span>{item.count ?? 0}</span><strong>{money(item.value ?? 0)}</strong>
              </li>)}</ul>
            </> : <p className="overview-empty">{pipeline.error ? 'Etapas indisponíveis.' : 'Nenhuma oportunidade em aberto.'}</p>}
          </Panel>
        </div>}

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
      </div>
    </div>
  </div>
}
