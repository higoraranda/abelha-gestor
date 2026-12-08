import { useEffect } from 'react'
import { ArrowRight, Bell, CalendarDays, ChevronRight, CreditCard, FolderOpen, Repeat2, Target, TriangleAlert } from 'lucide-react'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import type { AppView } from '@/lib/navigation'
import { useAuthStore } from '@/store/auth'
import { civilDate, money, today } from '@/types/crm'
import type { PersonalNotice, PersonalProject } from '@/types/personal'
import type { Finance, Subscriptions } from './personalData'
import '../DashboardPage.css'
import './PersonalHome.css'
import './PersonalWorkspace.css'

interface Props {
  onOpen: (view: AppView, id?: string) => void
  onNotices?: () => void
  canProjects?: boolean
  canFinance?: boolean
  canSubscriptions?: boolean
}

const timezone = 'America/Sao_Paulo'
const dateLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeZone: timezone })
const hourLabel = new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone })
const financeUrl = '/?space=personal&view=personal-finance'
const subscriptionsUrl = '/?space=personal&view=personal-subscriptions'

function attentionGroups(notices: PersonalNotice[], canFinance: boolean, canSubscriptions: boolean) {
  const groups = new Map<string, { notice: PersonalNotice; count: number }>()
  for (const notice of notices) {
    const isFinanceNotice = canFinance && notice.url === financeUrl && notice.title !== 'Como está sua fatura hoje?'
    const isSubscriptionNotice = canSubscriptions && notice.url === subscriptionsUrl
    if (notice.read_at || (!isFinanceNotice && !isSubscriptionNotice)) continue
    const key = JSON.stringify([notice.url, notice.title, notice.detail])
    const group = groups.get(key)
    if (group) group.count += 1
    else groups.set(key, { notice, count: 1 })
  }
  return [...groups.values()]
}

export default function PersonalHome({
  onOpen, onNotices, canProjects = true, canFinance = true, canSubscriptions = true,
}: Props) {
  const name = useAuthStore(state => state.user?.name)?.trim().split(/\s+/, 1)[0]
  const canSeeNotices = canFinance || canSubscriptions
  const projects = useRemote<PersonalProject[]>(canProjects ? '/api/v1/personal/projects' : null)
  const finance = useRemote<Finance>(canFinance ? '/api/v1/personal/finance' : null)
  const subscriptions = useRemote<Subscriptions>(canSubscriptions ? '/api/v1/personal/subscriptions' : null)
  const notices = useRemote<PersonalNotice[]>(canSeeNotices ? '/api/v1/personal/notifications' : null)
  const reminder = useRemote<{ due: boolean }>(canFinance ? '/api/v1/personal/finance/reminder' : null)
  const reloadReminder = reminder.reload
  const reloadNotices = notices.reload

  useEffect(() => {
    const refresh = () => {
      if (document.hidden || !navigator.onLine) return
      if (canFinance) reloadReminder()
      if (canSeeNotices) reloadNotices()
    }
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [canFinance, canSeeNotices, reloadReminder, reloadNotices])

  const now = new Date()
  const day = today()
  const hour = Number(hourLabel.format(now))
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  const openProjects = projects.data?.filter(project => project.status !== 'done' && project.pipeline_stage !== 'completed')
  const activeProjects = openProjects?.filter(project => project.status === 'active' || (project.status !== 'paused' && project.pipeline_stage === 'development')).length
  const attention = notices.data ? attentionGroups(notices.data, canFinance, canSubscriptions) : null
  const invoiceDue = reminder.data?.due === true
  const currentInvoice = finance.data?.summary.current
  const selectedCycle = finance.data?.cycles.find(cycle => cycle.id === finance.data?.selected_cycle)
  const plan = finance.data?.plans.find(item => item.month.slice(0, 7) === day.slice(0, 7))
  const upcomingLimit = new Date(day + 'T12:00:00Z')
  upcomingLimit.setUTCDate(upcomingLimit.getUTCDate() + 7)
  const upcoming = subscriptions.data?.subscriptions.filter(subscription =>
    subscription.active && subscription.due_on.slice(0, 10) <= upcomingLimit.toISOString().slice(0, 10))
  const availableActions = canFinance || canProjects || canSubscriptions

  return <div className="module-page overview-v202 personal-v203 personal-day">
    <header className="page-heading personal-day-heading">
      <div><h1>Meu dia</h1><p className="page-subtitle">{greeting}{name ? `, ${name}` : ''}!</p></div>
      <time dateTime={day}><CalendarDays size={17} aria-hidden="true"/><span>{dateLabel.format(now)}</span></time>
    </header>

    {availableActions && <>
      <section className="overview-metrics personal-summary" aria-label="Resumo do dia">
        {canFinance && <article className="overview-metric"><span className="overview-metric-icon"><CreditCard size={17} aria-hidden="true"/></span><div>
          <span>Fatura atual</span>
          <strong>{currentInvoice == null ? '—' : money(Number(currentInvoice))}</strong>
          {finance.error ? <button type="button" className="text-button" onClick={finance.reload}>Reconsultar valor</button> :
            <small>{selectedCycle?.name ?? (finance.loading ? 'Consultando ciclos' : 'Sem ciclo cadastrado')}</small>}
          <small className={invoiceDue ? 'personal-due' : undefined} aria-live="polite">
            {reminder.error ? <button type="button" className="text-button" onClick={reminder.reload}>Reconsultar lembrete</button> :
              reminder.data ? invoiceDue ? 'Atualização pendente' : 'Sem lembrete pendente' : 'Consultando lembrete…'}
          </small>
        </div></article>}
        {canFinance && <article className="overview-metric"><span className="overview-metric-icon"><Target size={17} aria-hidden="true"/></span><div>
          <span>Guardado neste mês</span><strong>{plan ? money(Number(plan.saved)) : '—'}</strong>
          <small>{plan ? 'Meta de ' + money(Number(plan.savings_goal)) : finance.loading ? 'Consultando metas' : finance.error ? 'Metas indisponíveis' : 'Sem meta mensal'}</small>
        </div></article>}
        {canProjects && <article className="overview-metric"><span className="overview-metric-icon"><FolderOpen size={17} aria-hidden="true"/></span><div>
          <span>Projetos ativos</span><strong>{activeProjects ?? '—'}</strong>
          <small>{openProjects ? `${openProjects.length} em aberto` : projects.error ? 'Projetos indisponíveis' : 'Consultando projetos'}</small>
        </div></article>}
        {canSubscriptions && <article className="overview-metric"><span className="overview-metric-icon"><Repeat2 size={17} aria-hidden="true"/></span><div>
          <span>Vencimentos de assinaturas</span><strong>{upcoming?.length ?? '—'}</strong>
          <small>{subscriptions.error ? 'Assinaturas indisponíveis' : 'Até 7 dias, incluindo vencidas'}</small>
        </div></article>}
      </section>

      <div className="personal-day-actions" aria-label="Ações rápidas">
        {canFinance && <button type="button" className={invoiceDue ? 'button button-primary' : 'button button-secondary'} onClick={() => onOpen('personal-finance')}>
          <CreditCard size={17} aria-hidden="true"/>{invoiceDue ? 'Atualizar fatura' : 'Abrir faturas'}
        </button>}
        {canProjects && <button type="button" className="button button-secondary" onClick={() => onOpen('personal-projects')}>
          <FolderOpen size={17} aria-hidden="true"/>Acessar projetos
        </button>}
        {canSubscriptions && <button type="button" className="button button-secondary" onClick={() => onOpen('personal-subscriptions')}>
          <Repeat2 size={17} aria-hidden="true"/>Ver assinaturas
        </button>}
      </div>

      <div className="overview-grid personal-day-details">
        {canProjects && <section className="crm-panel overview-panel" aria-labelledby="day-projects">
          <header><h2 id="day-projects">Próximas ações</h2></header>
          {projects.error ? <ErrorState message={projects.error} retry={projects.reload}/>
            : !openProjects ? <LoadingState/>
            : !openProjects.length ? <p className="overview-empty">Você ainda não tem projetos em aberto.</p>
            : <ul className="overview-queue">{openProjects.slice(0, 5).map(project => <li key={project.id}>
              <button type="button" className="overview-queue-item" aria-label={project.name} onClick={() => onOpen('personal-projects', project.id)}>
                <span><strong>{project.name}</strong>{project.next_step && <small>{project.next_step}</small>}
                  {project.current_milestone && <small>Marco pendente · {project.current_milestone}</small>}
                  {project.blockers?.trim() && <small className="personal-day-blocker"><TriangleAlert size={13} aria-hidden="true"/> {project.blockers}</small>}
                </span><ChevronRight size={16} aria-hidden="true"/>
              </button>
            </li>)}</ul>}
        </section>}

        {canSubscriptions && <section className="crm-panel overview-panel" aria-labelledby="day-subscriptions">
          <header><h2 id="day-subscriptions">Próximos vencimentos</h2></header>
          {subscriptions.error ? <ErrorState message={subscriptions.error} retry={subscriptions.reload}/>
            : !upcoming ? <LoadingState/>
            : !upcoming.length ? <p className="overview-empty">Nenhuma assinatura vence nos próximos sete dias.</p>
            : <ul className="overview-queue">{upcoming.slice(0, 5).map(item => <li key={item.id}>
              <button type="button" className="overview-queue-item" onClick={() => onOpen('personal-subscriptions')}>
                <span><strong>{item.name}</strong><small>{civilDate(item.due_on)} · {item.due_on.slice(0, 10) < day ? 'Vencida' : item.frequency === 'monthly' ? 'Mensal' : 'Anual'}</small></span>
                <span className="personal-money">{money(Number(item.amount))}</span>
              </button>
            </li>)}</ul>}
        </section>}

        {canSeeNotices && <section className="crm-panel overview-panel personal-day-notices" aria-labelledby="day-notices">
          <header>
            <h2 id="day-notices"><Bell size={16} aria-hidden="true"/> Avisos</h2>
            {onNotices && <button type="button" className="text-button" onClick={onNotices}>Ver avisos <ArrowRight size={15} aria-hidden="true"/></button>}
          </header>
          {notices.error ? <ErrorState message={notices.error} retry={notices.reload}/>
            : !attention ? <LoadingState/>
            : !attention.length ? <p className="overview-empty">Nenhum aviso pendente.</p>
            : <ul className="overview-queue">{attention.slice(0, 4).map(({ notice, count }) => <li key={notice.id}>
              <button type="button" className="overview-queue-item" onClick={() => onOpen(notice.url === financeUrl ? 'personal-finance' : 'personal-subscriptions')}>
                <span><strong>{notice.title}{count > 1 && ` · ${count} avisos`}</strong>{notice.detail && <small>{notice.detail}</small>}</span>
                <ChevronRight size={16} aria-hidden="true"/>
              </button>
            </li>)}</ul>}
        </section>}
      </div>
    </>}

    {!availableActions && <section className="crm-panel"><EmptyState title="Seu espaço pessoal" text="As atividades aparecem aqui quando os módulos do Personal estiverem disponíveis."/></section>}
  </div>
}
