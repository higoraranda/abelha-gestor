import { Activity, ArrowLeft, Building2, LayoutDashboard, MailPlus, Package, SlidersHorizontal, UsersRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import AccountInvites from '@/components/personal/AccountInvites'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { useRemote } from '@/hooks/useRemote'
import { useSaasAccess } from '@/hooks/useSaasAccess'
import { adminQuery, type AdminFeature, type AdminPlan } from '@/lib/platformAdmin'
import { FeatureCatalog, PlanCatalog } from './AdminCatalog'
import { MutationDialog, type AdminMutation } from './AdminControls'
import { Organizations, Users } from './AdminDirectory'
import { AuditLog, Overview } from './AdminInsights'
import OrganizationDetail from './AdminOrganization'
import './AdminPage.css'

const sections = [
  { id: 'overview', label: 'Visão geral', icon: LayoutDashboard, description: 'Contas, planos e disponibilidade da plataforma.' },
  { id: 'organizations', label: 'Organizações', icon: Building2, description: 'Gerencie planos, acessos e limites por organização.' },
  { id: 'users', label: 'Usuários', icon: UsersRound, description: 'Consulte e gerencie o estado das contas.' },
  { id: 'plans', label: 'Planos', icon: Package, description: 'Configure os recursos e limites de cada plano.' },
  { id: 'features', label: 'Funcionalidades', icon: SlidersHorizontal, description: 'Controle a disponibilidade operacional dos recursos e integrações.' },
  { id: 'audit', label: 'Auditoria', icon: Activity, description: 'Acompanhe o histórico de alterações administrativas.' },
] as const

function AdminWorkspace() {
  const [params] = useSearchParams()
  const section = sections.find(item => item.id === params.get('section')) ?? sections[0]
  const org = params.get('org') ?? undefined
  const needsPlans = section.id === 'plans' || section.id === 'organizations' || section.id === 'users'
  const needsCatalog = section.id === 'plans' || section.id === 'features' || (section.id === 'organizations' && Boolean(org))
  const plans = useRemote<AdminPlan[]>(needsPlans ? adminQuery('plans') : null)
  const catalog = useRemote<AdminFeature[]>(needsCatalog ? adminQuery('features') : null)
  const [mutation, setMutation] = useState<AdminMutation | null>(null)
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  const navigation = useRef<HTMLElement>(null)

  useEffect(() => {
    const nav = navigation.current
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !active) return

    function revealCurrent() {
      if (!nav || !active) return
      const bounds = nav.getBoundingClientRect()
      const item = active.getBoundingClientRect()
      if (item.left < bounds.left || item.right > bounds.right) {
        nav.scrollLeft += item.left - bounds.left - (bounds.width - item.width) / 2
      }
    }

    const resize = new ResizeObserver(revealCurrent)
    resize.observe(nav)
    revealCurrent()
    return () => resize.disconnect()
  }, [section.id])

  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [section.id, org])

  function edit(next: AdminMutation) { setNotice(''); setMutation(next) }

  let content
  if (plans.error || catalog.error) content = <ErrorState message={plans.error ?? catalog.error ?? ''} retry={() => { plans.reload(); catalog.reload() }}/>
  else if ((needsPlans && !plans.data) || (needsCatalog && !catalog.data)) content = <LoadingState/>
  else if (section.id === 'organizations') content = org ?
    <OrganizationDetail id={org} plans={plans.data ?? []} catalog={catalog.data ?? []} edit={edit}/> : <Organizations plans={plans.data ?? []}/>
  else if (section.id === 'users') content = <div className="admin-content">
    <Users key={org ?? 'all'} organizationId={org} plans={plans.data ?? []} edit={edit}/>
    {!org && <div className="admin-invites" id="admin-invites" tabIndex={-1}><AccountInvites/></div>}
  </div>
  else if (section.id === 'plans') content = <PlanCatalog plans={plans.data ?? []} catalog={catalog.data ?? []} edit={edit}/>
  else if (section.id === 'features') content = <FeatureCatalog catalog={catalog.data ?? []} edit={edit}/>
  else if (section.id === 'audit') content = <>
    {org && <Link className="button button-secondary admin-back" to="/admin?section=audit">Ver toda a auditoria</Link>}
    <AuditLog key={org ?? 'all'} organizationId={org}/>
  </>
  else content = <Overview/>

  return <div className="admin-shell">
    <a className="skip-link" href="#admin-main">Ir para o conteúdo</a>
    <header className="admin-rail" aria-label="Abelha Admin">
      <div className="admin-brand"><img src="/bee-mark.png" alt=""/><span>Abelha <strong>Admin</strong></span></div>
      <nav ref={navigation} className="admin-navigation" aria-label="Navegação administrativa">
        {sections.map(({ id, label, icon: Icon }) => <Link key={id} to={id === 'overview' ? '/admin' : `/admin?section=${id}`}
          aria-current={section.id === id ? 'page' : undefined} className={`admin-nav-item${section.id === id ? ' admin-nav-active' : ''}`}>
          <Icon size={18} strokeWidth={1.8} aria-hidden="true"/><span>{label}</span>
        </Link>)}
      </nav>
      <div className="admin-rail-footer"><ThemeToggle/><Link to="/" className="admin-inline-link"><ArrowLeft size={17} aria-hidden="true"/> CRM</Link></div>
    </header>
    <main id="admin-main" className="admin-main" tabIndex={-1}>
      <header className="admin-heading page-heading">
        <div><h1 ref={heading} tabIndex={-1}>{section.label}</h1><p className="page-subtitle">{section.description}</p></div>
        {section.id === 'users' && !org && <a className="button button-primary" href="#admin-invites"><MailPlus size={16} aria-hidden="true"/> Convites</a>}
      </header>
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {content}
    </main>
    {mutation && <MutationDialog mutation={mutation} onClose={() => setMutation(null)} onSuccess={message => { setNotice(message); setMutation(null) }}/>}
  </div>
}

export default function AdminPage() {
  const access = useSaasAccess()
  if (access.error) return <main className="admin-access-state"><ErrorState message={access.error} retry={access.reload}/><Link className="button button-secondary" to="/">Voltar ao Abelha</Link></main>
  if (!access.data && access.loading) return <main className="admin-access-state"><LoadingState/></main>
  if (access.data?.platformAdmin !== true) return <main className="admin-access-state">
    <EmptyState title="Acesso restrito" text="Somente o administrador da plataforma pode abrir o Abelha Admin.">
      <Link className="button button-secondary" to="/">Voltar ao Abelha</Link>
    </EmptyState>
  </main>
  return <AdminWorkspace/>
}
