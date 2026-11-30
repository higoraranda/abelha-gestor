import { Building2, Gauge, KeyRound, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useRemote } from '@/hooks/useRemote'
import { adminPageSize, adminQuery, count, dateLabel, periodLabel, type AdminAudit, type AdminOverview, type AdminPageResult } from '@/lib/platformAdmin'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { Pagination, StateLabel } from './AdminControls'

export function Overview() {
  const remote = useRemote<AdminOverview>(adminQuery('overview'))
  if (remote.error) return <ErrorState message={remote.error} retry={remote.reload} />
  if (!remote.data) return <LoadingState />
  const { users, organizations, plans, grants, features, usage, integrations } = remote.data
  const metrics = [
    { label: 'Usuários cadastrados', value: users.total, detail: `${count.format(users.active)} ativos nos últimos ${users.activityWindowDays} dias`, icon: UsersRound },
    { label: 'Organizações cadastradas', value: organizations.total, detail: `${count.format(organizations.active)} ativas`, icon: Building2 },
    { label: 'Organizações com Premium', value: organizations.premium, detail: `${count.format(grants.active)} liberações manuais vigentes`, icon: KeyRound },
    { label: 'Operações neste período', value: usage.operations, detail: periodLabel(usage.periodStart), icon: Gauge },
  ]
  return <div className="admin-content">
    <div className="admin-metrics" aria-label="Indicadores da plataforma">
      {metrics.map(({ label, value, detail, icon: Icon }, index) => <article className={`admin-metric${index === 2 ? ' admin-metric-accent' : ''}`} key={label}>
        <span className="admin-metric-icon"><Icon size={19} aria-hidden="true" /></span>
        <h2>{label}</h2>
        <strong>{count.format(value)}</strong>
        <p>{detail}</p>
      </article>)}
    </div>
    <div className="admin-overview-split">
      <section className="admin-panel" aria-labelledby="overview-plans">
        <div className="admin-panel-heading"><h2 id="overview-plans">Organizações por plano</h2><Link className="text-button" to="/admin?section=plans">Gerenciar planos</Link></div>
        {!plans.length ? <p className="admin-muted">Nenhum plano cadastrado.</p> : <ul className="admin-distribution">
          {plans.map(plan => <li key={plan.code}><div><span>{plan.name}</span><strong>{count.format(plan.count)}</strong></div>
            <progress max={Math.max(1, organizations.total, plan.count)} value={plan.count} aria-label={`Organizações no plano ${plan.name}`}/>
          </li>)}
        </ul>}
      </section>
      <section className="admin-panel" aria-labelledby="overview-availability">
        <div className="admin-panel-heading"><h2 id="overview-availability">Disponibilidade</h2><Link className="text-button" to="/admin?section=features">Gerenciar recursos</Link></div>
        <p className="admin-muted">{count.format(features.enabled)} de {count.format(features.total)} recursos habilitados.</p>
        {integrations.length === 0 ? <p className="admin-muted">Sem indicadores de integração.</p> : <ul className="admin-integrations">
          {integrations.map(item => <li key={item.key}><div><strong>{item.label}</strong>
            {item.configuredOrganizations !== undefined && <small>{count.format(item.configuredOrganizations)} organizações</small>}
          </div><StateLabel active={item.state === 'configured'}>{item.state === 'configured' ? 'Configurado' : 'Sem configuração'}</StateLabel></li>)}
        </ul>}
      </section>
    </div>
  </div>
}

const actionNames: Record<string, string> = {
  'plan.updated': 'Catálogo do plano alterado', 'organization.plan': 'Plano da organização alterado',
  'organization.entitlement': 'Liberação comercial alterada', 'feature.flag': 'Controle operacional alterado',
  'organization.feature_flag': 'Disponibilidade da organização alterada', 'user.status': 'Estado da conta alterado',
  'organization.status': 'Estado da organização alterado',
}
const changeFields: Record<string, string> = {
  code: 'Plano', name: 'Nome', description: 'Descrição', key: 'Recurso', enabled: 'Habilitado',
  mode: 'Modo', active: 'Ativo', status: 'Estado', decision: 'Liberação', limit: 'Limite',
  expiresAt: 'Vencimento', planCode: 'Plano', source: 'Origem', features: 'Recursos do plano',
}

function auditField(key: string, entry: unknown) {
  if (entry === null) return key === 'limit' ? 'Sem limite próprio' : 'Sem valor'
  if (typeof entry === 'boolean') return entry ? 'Sim' : 'Não'
  if (key === 'expiresAt' && typeof entry === 'string') return dateLabel(entry)
  if (key === 'features' && Array.isArray(entry)) return <ul>{entry.filter(item => item && typeof item.key === 'string').map(item => <li key={item.key}>{item.key} · {typeof item.limit === 'number' ? `${count.format(item.limit)} por mês` : 'Sem limite'}</li>)}</ul>
  if (typeof entry === 'string' || typeof entry === 'number') return String(entry)
  return null
}

function AuditValue({ value }: { value: AdminAudit['before'] }) {
  if (!value) return <span>Sem registro</span>
  const fields = Object.entries(value).filter(([key]) => Object.hasOwn(changeFields, key))
  return fields.length ? <dl className="admin-audit-values">{fields.map(([key, entry]) => <div key={key}>
    <dt>{changeFields[key]}</dt><dd>{auditField(key, entry)}</dd>
  </div>)}</dl> : <span>Sem valores resumidos</span>
}

export function AuditEntries({ items }: { items: AdminAudit[] }) {
  return items.length ? <ol className="admin-history">
    {items.map(item => <li key={item.id}>
      <details>
        <summary><span><strong>{actionNames[item.action] ?? item.action}</strong><small>{item.target}</small></span><time dateTime={item.createdAt}>{dateLabel(item.createdAt)}</time></summary>
        <div className="admin-audit-detail">
          <p>{item.reason}</p>
          <div className="admin-audit-comparison">
            <section><h3>Antes</h3><AuditValue value={item.before} /></section>
            <section><h3>Depois</h3><AuditValue value={item.after} /></section>
          </div>
          <dl className="admin-audit-values">
            <div><dt>Administrador</dt><dd>{item.actorUserId}</dd></div>
            {item.organizationId && <div><dt>Organização</dt><dd>{item.organizationId}</dd></div>}
            <div><dt>Correlação</dt><dd>{item.correlationId}</dd></div>
          </dl>
        </div>
      </details>
    </li>)}
  </ol> : <EmptyState title="Sem alterações registradas" text="As ações administrativas concluídas aparecem aqui." />
}

export function AuditLog({ organizationId }: { organizationId?: string }) {
  const [page, setPage] = useState(1)
  const remote = useRemote<AdminPageResult<AdminAudit>>(adminQuery('audit', { page, pageSize: adminPageSize, organizationId: organizationId ?? '' }))
  return <section className="admin-panel" aria-label="Histórico de auditoria">
    {remote.error ? <ErrorState message={remote.error} retry={remote.reload} /> : !remote.data ? <LoadingState /> : <>
      <AuditEntries items={remote.data.items} />
      {!!remote.data.total && <Pagination data={remote.data} onPage={setPage} loading={remote.loading} />}
    </>}
  </section>
}
