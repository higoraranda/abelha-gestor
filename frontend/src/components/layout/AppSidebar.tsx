import * as Dialog from '@radix-ui/react-dialog'
import {
  Bell, CalendarDays, Calculator, ChartColumn, ChevronDown, ChevronRight, CircleDollarSign,
  ContactRound, Download, FileText, FolderKanban, House, LayoutDashboard, LogOut, Menu,
  Plus, Radar, Receipt, Search, Settings, ShieldCheck, Tags, Waypoints, Wrench, X, type LucideIcon,
} from 'lucide-react'
import { useRef, useState, useSyncExternalStore } from 'react'
import { CRM_PRIMARY_NAVIGATION, CRM_TOOLS, NAVIGATION, PERSONAL_NAVIGATION, type AppView, type AppSpace } from '@/lib/navigation'
import ThemeToggle from '@/components/ui/ThemeToggle'

export type { AppView } from '@/lib/navigation'

interface Props {
  space: AppSpace
  activeView: AppView
  pendingReminders: number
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

const compactQuery = '(width < 1024px)'
const runImmediately = (action: () => void) => action()

function subscribeToWidth(listener: () => void) {
  const media = window.matchMedia(compactQuery)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}

function itemAvailable(id: AppView, props: Props) {
  return (props.viewAllowed?.(id) ?? true) &&
    (id !== 'proposals' || props.commercialEnabled) &&
    (id !== 'growth' || props.growthEnabled)
}

function WorkspaceBar({ props, menu }: { props: Props; menu?: React.ReactNode }) {
  const crm = props.space === 'crm'
  const items = crm ? NAVIGATION : PERSONAL_NAVIGATION
  const activeLabel = itemAvailable(props.activeView, props) ? items.find(item => item.id === props.activeView)?.label : undefined
  return (
    <header className={'workspace-bar' + (menu ? ' workspace-mobile-bar' : '')} aria-label="Barra do espaço de trabalho">
      {menu}
      <div className="workspace-location">
        <span>{crm ? 'CRM' : 'Personal'}</span>
        {activeLabel && <><ChevronRight size={13} aria-hidden="true" /><strong>{activeLabel}</strong></>}
      </div>
      <div className="workspace-actions">
        {crm && props.onSearch && (
          <button type="button" className="workspace-search" aria-label="Busca global" title="Busca global" aria-keyshortcuts="Control+K Meta+K" onClick={props.onSearch}>
            <Search size={18} aria-hidden="true" /><span>Buscar</span><kbd aria-hidden="true">Ctrl K</kbd>
          </button>
        )}
        {crm && props.onCreate && (
          <button type="button" className="button button-primary workspace-create" aria-label="Novo contato" title="Novo contato" onClick={props.onCreate}>
            <Plus size={18} aria-hidden="true" /><span>Novo contato</span>
          </button>
        )}
        <div className="workspace-account">
          <ThemeToggle />
          {props.onNotifications && (
            <button type="button" className="icon-button" aria-label="Abrir notificações" title="Notificações" onClick={props.onNotifications}>
              <Bell size={19} aria-hidden="true" />
              {props.pendingReminders > 0 && <span className="notification-dot" aria-hidden="true" />}
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

function SidebarContents({ props, run = runImmediately, compact = false }: {
  props: Props
  run?: (action: () => void) => void
  compact?: boolean
}) {
  const crm = props.space === 'crm'
  const primary = (crm ? CRM_PRIMARY_NAVIGATION : PERSONAL_NAVIGATION).filter(item => itemAvailable(item.id, props))
  const tools = crm ? CRM_TOOLS.filter(item => itemAvailable(item.id, props)) : []
  const { onAdmin, onPlan, onExport, onLogout } = props

  function renderItem({ id, label }: { id: AppView; label: string }) {
    const Icon = icons[id]
    const active = id === props.activeView
    return (
      <button key={id} type="button" className={'sidebar-nav-item' + (active ? ' is-active' : '')}
        aria-current={active ? 'page' : undefined} onClick={() => run(() => props.onChange(id))}>
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
      </button>
    )
  }

  const defaultView = primary.find(({id}) => id === (crm ? 'overview' : 'personal-overview')) ?? primary[0]
  return (
    <>
      <div className="sidebar-brand-row">
        <button type="button" className="sidebar-brand" aria-label="Ir para a visão geral" disabled={!defaultView} onClick={() => defaultView && run(() => props.onChange(defaultView.id))}>
          <img className="brand-mark" src="/bee-mark.png" alt="" /><span className="brand-name">abelha</span>
        </button>
        {compact && <Dialog.Close className="icon-button sidebar-dismiss" aria-label="Fechar menu"><X size={20} aria-hidden="true" /></Dialog.Close>}
      </div>

      <div className="space-switch" role="group" aria-label="Ambiente do Abelha">
        <button type="button" aria-pressed={crm} onClick={() => run(() => props.onSpace('crm'))}>CRM</button>
        <button type="button" aria-pressed={!crm} onClick={() => run(() => props.onSpace('personal'))}>Personal</button>
      </div>

      <nav className="sidebar-navigation" aria-label="Navegação principal">{primary.map(renderItem)}</nav>

      {(tools.length > 0 || (crm && onExport)) && (
        <details className="sidebar-tools" key={props.activeView} open={tools.some(item => item.id === props.activeView) || undefined}>
          <summary className="sidebar-nav-item">
            <Wrench size={18} strokeWidth={1.8} aria-hidden="true" /><span>Ferramentas</span><ChevronDown className="sidebar-tools-chevron" size={15} aria-hidden="true" />
          </summary>
          <nav className="sidebar-tool-links" aria-label="Ferramentas comerciais">
            {tools.map(renderItem)}
            {onExport && <button type="button" className="sidebar-nav-item" aria-label="Exportar dados" onClick={() => run(onExport)}><Download size={18} aria-hidden="true" /><span>Exportar dados</span></button>}
          </nav>
        </details>
      )}

      {(onPlan || onAdmin || onLogout) && (
        <div className="sidebar-footer">
          {onPlan && <button type="button" className="sidebar-nav-item" onClick={() => run(onPlan)}><Tags size={18} aria-hidden="true" /><span>Meu plano</span></button>}
          {onAdmin && <button type="button" className="sidebar-nav-item" onClick={() => run(onAdmin)}><ShieldCheck size={18} aria-hidden="true" /><span>Abelha Admin</span></button>}
          {onLogout && <button type="button" className="sidebar-nav-item" onClick={() => run(onLogout)}><LogOut size={18} aria-hidden="true" /><span>Sair da conta</span></button>}
        </div>
      )}
    </>
  )
}

function MobileSidebar(props: Props) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const nextAction = useRef<(() => void) | null>(null)

  function run(action: () => void) {
    nextAction.current = action
    setOpen(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <WorkspaceBar props={props} menu={
        <Dialog.Trigger ref={trigger} className="icon-button" aria-label="Abrir menu">
          <Menu size={22} aria-hidden="true" />
        </Dialog.Trigger>
      } />
      <Dialog.Portal>
        <Dialog.Overlay className="workspace-drawer-overlay" />
        <Dialog.Content className="app-sidebar workspace-sidebar workspace-drawer" aria-describedby={undefined}
          onCloseAutoFocus={event => {
            const action = nextAction.current
            nextAction.current = null
            if (action) {
              event.preventDefault()
              trigger.current?.focus()
              action()
            }
          }}
          onKeyDown={event => {
            if (props.onSearch && props.space === 'crm' && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.stopPropagation()
              run(props.onSearch)
            }
          }}>
          <Dialog.Title className="sr-only">Menu do Abelha</Dialog.Title>
          <SidebarContents props={props} compact run={run} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export default function AppSidebar(props: Props) {
  const compact = useSyncExternalStore(subscribeToWidth, () => window.matchMedia(compactQuery).matches, () => false)
  if (compact) return <MobileSidebar {...props} />
  return (
    <>
      <aside className="app-sidebar workspace-sidebar" aria-label="Menu do Abelha"><SidebarContents props={props} /></aside>
      <WorkspaceBar props={props} />
    </>
  )
}
