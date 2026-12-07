import { useEffect } from 'react'
import { ArrowRight, ArrowUpRight, Bell, CalendarDays, CreditCard, FolderOpen, Repeat2, TriangleAlert } from 'lucide-react'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import type { AppView } from '@/lib/navigation'
import { useAuthStore } from '@/store/auth'
import { today } from '@/types/crm'
import type { PersonalNotice, PersonalProject } from '@/types/personal'
import './PersonalHome.css'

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
  const hour = Number(hourLabel.format(now))
  const greeting = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  const openProjects = projects.data?.filter(project => project.status !== 'done' && project.pipeline_stage !== 'completed')
  const activeProjects = openProjects?.filter(project => project.status === 'active').length
  const attention = notices.data ? attentionGroups(notices.data, canFinance, canSubscriptions) : null
  const attentionCount = attention?.reduce((sum, group) => sum + group.count, 0)
  const invoiceDue = reminder.data?.due === true
  const availableActions = canFinance || canProjects || canSubscriptions

  return <div className="module-page personal-day">
    <header className="page-heading personal-day-heading">
      <div>
        <p>{greeting}{name ? `, ${name}` : ''}!</p>
        <h1>Meu dia</h1>
      </div>
      <time dateTime={today()}><CalendarDays size={17} aria-hidden="true"/><span>{dateLabel.format(now)}</span></time>
    </header>

    {availableActions && <>
      <section className="personal-day-panel personal-day-summary" aria-labelledby="day-summary">
        <h2 id="day-summary">Resumo do dia</h2>
        <dl>
          {canFinance && <div className={invoiceDue ? 'is-due' : undefined}>
            <dt><CreditCard size={16} aria-hidden="true"/>Fatura diária</dt>
            <dd>{reminder.error ? <button type="button" className="text-button" onClick={reminder.reload}>Reconsultar fatura</button>
              : reminder.data ? invoiceDue ? 'Atualização pendente' : 'Sem lembrete pendente' : 'Consultando…'}</dd>
          </div>}
          {canProjects && <div>
            <dt><FolderOpen size={16} aria-hidden="true"/>Projetos ativos</dt>
            <dd>{projects.error ? 'Indisponível' : activeProjects ?? 'Consultando…'}</dd>
          </div>}
          {canSeeNotices && <div>
            <dt><Bell size={16} aria-hidden="true"/>Avisos não lidos</dt>
            <dd>{notices.error ? 'Indisponível' : attentionCount ?? 'Consultando…'}</dd>
          </div>}
        </dl>
      </section>

      <section className="personal-day-actions" aria-labelledby="day-actions">
        <h2 id="day-actions">Ações rápidas</h2>
        <div>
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
      </section>

      <div className="personal-day-details">
        {canProjects && <section className="personal-day-panel" aria-labelledby="day-projects">
          <h2 id="day-projects">Continue de onde parou</h2>
          {projects.error ? <ErrorState message="Tente consultar seus projetos novamente." retry={projects.reload}/>
            : !openProjects ? <LoadingState/>
            : !openProjects.length ? <p className="personal-day-empty">Você ainda não tem projetos em aberto.</p>
            : <ul>{openProjects.slice(0, 4).map(project => <li key={project.id}>
              <button type="button" className="personal-day-project" onClick={() => onOpen('personal-projects', project.id)}>
                <span>{project.name}</span><ArrowUpRight size={16} aria-hidden="true"/>
              </button>
              <p>{project.next_step?.trim() || 'Sem próxima ação definida.'}</p>
              {project.blockers?.trim() && <p className="personal-day-blocker"><TriangleAlert size={15} aria-hidden="true"/><span>Bloqueio: {project.blockers}</span></p>}
            </li>)}</ul>}
        </section>}

        {canSeeNotices && <section className="personal-day-panel" aria-labelledby="day-notices">
          <header className="personal-day-panel-heading">
            <h2 id="day-notices">Para sua atenção</h2>
            {onNotices && <button type="button" className="text-button personal-day-notices-link" onClick={onNotices}>Ver avisos <ArrowRight size={15} aria-hidden="true"/></button>}
          </header>
          {notices.error ? <ErrorState message="Tente consultar seus avisos novamente." retry={notices.reload}/>
            : !attention ? <LoadingState/>
            : !attention.length ? <p className="personal-day-empty">Nenhum aviso pendente.</p>
            : <ul>{attention.slice(0, 4).map(({ notice, count }) => <li key={notice.id}>
              <strong>{notice.title}</strong>
              {count > 1 && <small className="personal-day-notice-count">{count} avisos</small>}
              {notice.detail && <p>{notice.detail}</p>}
            </li>)}</ul>}
        </section>}
      </div>
    </>}

    {!availableActions && <p className="personal-day-empty">As atividades aparecem aqui quando os módulos do Personal estiverem disponíveis.</p>}
  </div>
}
