import { ArrowUpRight, Building2, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { adminPageSize, adminQuery, count, dateLabel, sourceLabel, type AdminOrganization, type AdminPageResult, type AdminPlan, type AdminUser } from '@/lib/platformAdmin'
import { Pagination, SearchField, StateLabel, type AdminMutation } from './AdminControls'

const roleLabels: Record<string, string> = { owner: 'Proprietário', member: 'Membro por convite' }

function DirectoryHead({ labels }: { labels: string[] }) {
  return <div className="admin-directory-head" aria-hidden="true">{labels.map(label => <span key={label}>{label}</span>)}</div>
}

function StatusFilter({ value, change }: { value: string; change: (value: string) => void }) {
  return <label className="login-field"><span>Estado</span><select value={value} onChange={event => change(event.target.value)}>
    <option value="">Todos</option><option value="active">Ativas</option><option value="suspended">Suspensas</option>
  </select></label>
}

export function Organizations({ plans }: { plans: AdminPlan[] }) {
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [state, setState] = useState('')
  const [plan, setPlan] = useState('')
  const [page, setPage] = useState(1)
  const remote = useRemote<AdminPageResult<AdminOrganization>>(adminQuery('organizations', { q: term, state, plan, page, pageSize: adminPageSize }))
  const planNames = new Map(plans.map(item => [item.code, item.name]))
  return <section className="admin-panel" aria-labelledby="admin-organizations-directory">
    <div className="admin-panel-heading"><h2 id="admin-organizations-directory">Organizações cadastradas</h2></div>
    <div className="admin-filters">
      <SearchField label="Buscar organização" value={query} onChange={setQuery} onCommit={next => { setTerm(next); setPage(1) }}/>
      <StatusFilter value={state} change={next => { setState(next); setPage(1) }}/>
      <label className="login-field"><span>Plano</span><select value={plan} onChange={event => { setPlan(event.target.value); setPage(1) }}>
        <option value="">Todos</option>{plans.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
      </select></label>
    </div>
    {remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : !remote.data ? <LoadingState/> : <>
      {remote.data.items.length ? <>
        <DirectoryHead labels={['Organização', 'Plano', 'Estado', 'Última atividade', 'Ações']}/>
        <ul className="admin-directory" aria-label="Resultados de organizações">{remote.data.items.map(item => <li className="admin-directory-row" key={item.id}>
          <div className="admin-directory-identity"><span className="admin-directory-icon"><Building2 size={17} aria-hidden="true"/></span><div><strong>{item.name}</strong><small>{count.format(item.userCount)} {item.userCount === 1 ? 'usuário' : 'usuários'}</small></div></div>
          <div><span>{planNames.get(item.planCode) ?? item.planCode}</span><small>{sourceLabel(item.planSource)}</small></div>
          <div><span><StateLabel active={item.active}/></span><small>Desde {dateLabel(item.createdAt)}</small></div>
          <div><small className="admin-mobile-label">Última atividade</small><span>{dateLabel(item.lastActivityAt)}</span></div>
          <Link className="button button-secondary" to={`/admin?section=organizations&org=${encodeURIComponent(item.id)}`} aria-label={`Abrir organização ${item.name}`}>Gerenciar <ArrowUpRight size={16} aria-hidden="true"/></Link>
        </li>)}</ul></> : <EmptyState title="Nenhuma organização encontrada" text={term || state || plan ? 'Altere a busca ou os filtros para consultar outras organizações.' : 'As organizações cadastradas aparecem aqui.'}/>}
      {!!remote.data.total && <Pagination data={remote.data} onPage={setPage} loading={remote.loading} />}
    </>}
  </section>
}

function userStatusMutation(user: AdminUser): AdminMutation {
  const verb = user.platformActive ? 'Suspender' : 'Reativar'
  return {
    title: `${verb} conta`, description: user.platformActive ? `Esta ação encerra o acesso de ${user.name || user.email} à plataforma.` : `Esta ação remove a suspensão de ${user.name || user.email} na plataforma. As permissões da organização continuam valendo.`,
    submitLabel: `${verb} conta`, dangerous: user.platformActive, path: `/users/${encodeURIComponent(user.id)}/status`,
    payload: () => ({ active: !user.platformActive }),
  }
}

export function Users({ organizationId, plans, edit }: { organizationId?: string; plans: AdminPlan[]; edit: (mutation: AdminMutation) => void }) {
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [state, setState] = useState('')
  const [page, setPage] = useState(1)
  const remote = useRemote<AdminPageResult<AdminUser>>(adminQuery('users', { q: term, state, organizationId: organizationId ?? '', page, pageSize: adminPageSize }))
  const planNames = new Map(plans.map(item => [item.code, item.name]))
  return <section className="admin-panel" aria-labelledby="admin-users-directory">
    <div className="admin-panel-heading"><h2 id="admin-users-directory">Usuários cadastrados</h2></div>
    <div className="admin-filters">
      <SearchField label="Buscar por nome ou e-mail" value={query} onChange={setQuery} onCommit={next => { setTerm(next); setPage(1) }}/>
      <StatusFilter value={state} change={next => { setState(next); setPage(1) }}/>
      {organizationId && <Link className="button button-secondary" to="/admin?section=users">Exibir todas as organizações</Link>}
    </div>
    {remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : !remote.data ? <LoadingState/> : <>
      {remote.data.items.length ? <>
        <DirectoryHead labels={['Conta', 'Organização e perfil', 'Estado', 'Última atividade', 'Ações']}/>
        <ul className="admin-directory" aria-label="Resultados de usuários">{remote.data.items.map(user => <li className="admin-directory-row" key={user.id}>
          <div className="admin-directory-identity"><span className="admin-directory-icon"><UserRound size={17} aria-hidden="true"/></span><div><strong>{user.name || 'Sem nome cadastrado'}</strong><small>{user.email}</small></div></div>
          <div><Link className="admin-inline-link" to={`/admin?section=organizations&org=${encodeURIComponent(user.organizationId)}`}>{user.organizationName}</Link>
            <small>{user.betaTester ? <span className="admin-profile-badge">Beta Tester</span> : (roleLabels[user.role] ?? user.role)+' · '+(planNames.get(user.planCode) ?? user.planCode)}</small></div>
          <div><StateLabel active={user.active}/><small>Criado em {dateLabel(user.createdAt)}</small>
            {!user.active && !user.platformActive && <small>Suspensão da conta</small>}
            {!user.active && user.platformActive && !user.organizationActive && <small>Organização suspensa</small>}</div>
          <div><small className="admin-mobile-label">Última atividade</small><span>{dateLabel(user.lastActivityAt)}</span></div>
          {user.platformOwner ? <small>Administrador da plataforma</small> : <button type="button" className={`button ${user.platformActive ? 'button-danger-ghost' : 'button-secondary'}`}
            aria-label={`${user.platformActive ? 'Suspender' : 'Reativar'} conta de ${user.name || user.email}`}
            onClick={() => edit(userStatusMutation(user))}>{user.platformActive ? 'Suspender' : 'Reativar'}</button>}
        </li>)}</ul></> : <EmptyState title="Nenhum usuário encontrado" text={term || state || organizationId ? 'Altere a busca ou os filtros para consultar outras contas.' : 'As contas cadastradas aparecem aqui.'}/>}
      {!!remote.data.total && <Pagination data={remote.data} onPage={setPage} loading={remote.loading} />}
    </>}
  </section>
}
