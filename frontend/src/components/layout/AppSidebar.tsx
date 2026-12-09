import {
  Bell, CalendarDays, Calculator, ChartColumn, ChevronDown, CircleDollarSign, CircleUserRound,
  ContactRound, Download, FileText, FolderKanban, House, LayoutDashboard, LogOut, Plus, Radar,
  Receipt, Search, Settings, ShieldCheck, Tags, Waypoints, Wrench, type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { CRM_PRIMARY_NAVIGATION, CRM_TOOLS, PERSONAL_NAVIGATION, type AppView, type AppSpace } from '@/lib/navigation'
import ThemeToggle from '@/components/ui/ThemeToggle'

export type { AppView } from '@/lib/navigation'

interface Props {
  space: AppSpace
  activeView: AppView
  pendingReminders: number
  accountName?: string | null
  onSpace: (space: AppSpace) => void
  onChange: (view: AppView) => void
  onNotifications?: () => void
  onSearch?: () => void
  onCreate?: () => void
  onExport?: () => void
  viewAllowed?: (view: AppView) => boolean
  onLogout?: () => void
  onAdmin?: () => void
  onPlan?: () => void
  commercialEnabled?: boolean
  growthEnabled?: boolean
}

const icons: Record<AppView, LucideIcon> = {
  overview: LayoutDashboard, pipeline: Waypoints, clients: ContactRound, agenda: CalendarDays,
  finance: CircleDollarSign, growth: ChartColumn, deliveries: FolderKanban, settings: Settings,
  leads: Radar, reports: ChartColumn, 'quote-models': Calculator, proposals: FileText,
  'personal-overview': House, 'personal-projects': FolderKanban, 'personal-finance': CircleDollarSign,
  'personal-subscriptions': Receipt, 'personal-settings': Settings,
}

function itemAvailable(id: AppView, props: Props) {
  return (props.viewAllowed?.(id) ?? true) &&
    (id !== 'proposals' || props.commercialEnabled) &&
    (id !== 'growth' || props.growthEnabled)
}

function NavigationMenu({ label, icon: Icon, active, children }: {
  label: string
  icon: LucideIcon
  active?: boolean
  children: ReactNode
}) {
  const root = useRef<HTMLDetailsElement>(null)
  const trigger = useRef<HTMLElement>(null)

  function close() {
    if (root.current) root.current.open = false
  }

  function dismiss() {
    close()
    trigger.current?.focus()
  }

  return (
    <details ref={root} className="workspace-menu" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) close()
    }} onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.preventDefault()
        dismiss()
      }
    }}>
      <summary ref={trigger} className="workspace-menu-trigger" data-active={active || undefined} aria-label={label} title={label}>
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="workspace-menu-body" onClick={event => {
        if (event.target instanceof Element && event.target.closest('button')) dismiss()
      }}>{children}</div>
    </details>
  )
}

export default function WorkspaceNavigation(props: Props) {
  const { space, activeView, accountName, onAdmin, onLogout, onPlan, onExport } = props
  const crm = space === 'crm'
  const modules = (crm ? CRM_PRIMARY_NAVIGATION : PERSONAL_NAVIGATION).filter(item => itemAvailable(item.id, props))
  const tools = crm ? CRM_TOOLS.filter(item => itemAvailable(item.id, props)) : []
  const defaultModule = modules[0]
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    function revealActive() {
      const active = nav?.querySelector<HTMLButtonElement>('[aria-current="page"]')
      if (!nav || !active) return
      const navRect = nav.getBoundingClientRect()
      const activeRect = active.getBoundingClientRect()
      if (activeRect.right > navRect.right || activeRect.left < navRect.left) {
        nav.scrollLeft += activeRect.left - navRect.left - (navRect.width - activeRect.width) / 2
      }
    }
    const resize = new ResizeObserver(revealActive)
    resize.observe(nav)
    revealActive()
    return () => resize.disconnect()
  }, [activeView, space])

  const shortcutOrder: AppView[] = crm
    ? ['clients', 'agenda', 'quote-models', 'proposals', 'leads']
    : ['personal-overview', 'personal-finance', 'personal-subscriptions', 'personal-settings']
  const shortcuts = shortcutOrder.flatMap(id => {
    const item = [...modules, ...tools].find(entry => entry.id === id)
    return item ? [item] : []
  })

  function item({ id, label }: { id: AppView; label: string }) {
    return (
      <button key={id} type="button" className="workspace-module" aria-current={id === activeView ? 'page' : undefined}
        aria-label={id === 'deliveries' ? label : undefined} onClick={() => props.onChange(id)}>
        <span>{id === 'deliveries' ? 'Projetos' : label}</span>
      </button>
    )
  }

  return (
    <>
      <header className="workspace-header" aria-label="Barra do espaço de trabalho">
        <div className="workspace-header-inner">
          <div className="workspace-identity">
            <button type="button" className="workspace-brand" aria-label="Ir para a visão geral" disabled={!defaultModule}
              onClick={() => defaultModule && props.onChange(defaultModule.id)}>
              <img src="/bee-mark.png" width="38" height="38" alt="" /><span>abelha</span>
            </button>
            <div className="space-switch" role="group" aria-label="Ambiente do Abelha">
              <button type="button" aria-pressed={crm} onClick={() => props.onSpace('crm')}>CRM</button>
              <button type="button" aria-pressed={!crm} onClick={() => props.onSpace('personal')}>Personal</button>
            </div>
          </div>

          <nav ref={navRef} className="workspace-modules" aria-label="Navegação principal">{modules.map(item)}</nav>

          <div className="workspace-actions" role="group" aria-label="Ações da conta">
            {crm && props.onSearch && (
              <button type="button" className="icon-button" aria-label="Busca global" title="Busca global (Ctrl + K)"
                aria-keyshortcuts="Control+K Meta+K" onClick={props.onSearch}>
                <Search size={18} aria-hidden="true" />
              </button>
            )}
            {crm && props.onCreate && (
              <button type="button" className="icon-button workspace-create" aria-label="Novo contato" title="Novo contato" onClick={props.onCreate}>
                <Plus size={20} aria-hidden="true" />
              </button>
            )}
            {props.onNotifications && (
              <button type="button" className="icon-button" aria-label="Abrir notificações" title="Notificações" onClick={props.onNotifications}>
                <Bell size={18} aria-hidden="true" />
                {props.pendingReminders > 0 && <span className="notification-dot" aria-hidden="true" />}
              </button>
            )}
            <ThemeToggle />
            {(onPlan || onAdmin || onLogout) && (
              <NavigationMenu label="Conta" icon={CircleUserRound}>
                {accountName && <p className="workspace-account-name">{accountName}</p>}
                {onPlan && <button type="button" className="workspace-menu-item" onClick={onPlan}><Tags size={17} aria-hidden="true" /><span>Meu plano</span></button>}
                {onAdmin && <button type="button" className="workspace-menu-item" onClick={onAdmin}><ShieldCheck size={17} aria-hidden="true" /><span>Abelha Admin</span></button>}
                {onLogout && <button type="button" className="workspace-menu-item" onClick={onLogout}><LogOut size={17} aria-hidden="true" /><span>Sair da conta</span></button>}
              </NavigationMenu>
            )}
          </div>
        </div>
      </header>

      {(shortcuts.length > 0 || tools.length > 0 || (crm && onExport)) && (
        <aside className="workspace-rail" aria-label="Atalhos do espaço de trabalho">
          <div className="workspace-rail-pod">
            {crm && props.onCreate && (
              <button type="button" className="workspace-rail-button workspace-rail-create" aria-label="Novo contato" title="Novo contato" onClick={props.onCreate}>
                <Plus size={19} aria-hidden="true" />
              </button>
            )}
            {shortcuts.map(({ id, label }) => {
              const Icon = icons[id]
              return <button key={id} type="button" className="workspace-rail-button" data-active={id === activeView || undefined}
                aria-label={'Atalho para ' + label} title={label} onClick={() => props.onChange(id)}>
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            })}
            {(tools.length > 0 || (crm && onExport)) && (
              <NavigationMenu label="Ferramentas" icon={Wrench} active={tools.some(entry => entry.id === activeView)}>
                <nav aria-label="Ferramentas comerciais">
                  {tools.map(({ id, label }) => {
                    const Icon = icons[id]
                    return <button key={id} type="button" className="workspace-menu-item" aria-current={id === activeView ? 'page' : undefined}
                      onClick={() => props.onChange(id)}>
                      <Icon size={17} aria-hidden="true" /><span>{label}</span>
                    </button>
                  })}
                  {onExport && <button type="button" className="workspace-menu-item" aria-label="Exportar dados" onClick={onExport}><Download size={17} aria-hidden="true" /><span>Exportar dados</span></button>}
                </nav>
              </NavigationMenu>
            )}
          </div>
        </aside>
      )}
    </>
  )
}
