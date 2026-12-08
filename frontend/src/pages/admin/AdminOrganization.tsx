import { ArrowLeft, SlidersHorizontal, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import { useRemote } from '@/hooks/useRemote'
import { adminQuery, count, dateLabel, periodLabel, quantityField, quantityMax, sourceLabel, type AdminEntitlement, type AdminFeature, type AdminOrganizationDetail, type AdminPlan, type AdminUsage } from '@/lib/platformAdmin'
import { APP_TIME_ZONE, localDateTimeToIso } from '@/lib/time'
import { StateLabel, type AdminMutation } from './AdminControls'
import { AuditEntries } from './AdminInsights'

const dateInputFormat = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: APP_TIME_ZONE,
})
const decisionNames = { allow: 'Concessão manual', deny: 'Bloqueio manual' }

function EntitlementFields({ rule, feature, defaultExpiry }: { rule: AdminEntitlement; feature: AdminFeature; defaultExpiry: string }) {
  const [decision, setDecision] = useState(rule.decision ?? 'inherit')
  return <>
    <label><span>Autorização comercial</span><select name="decision" value={decision} onChange={event => setDecision(event.target.value as typeof decision)}>
      <option value="inherit">Herdar acesso padrão</option><option value="allow">Conceder acesso</option><option value="deny">Bloquear acesso</option>
    </select></label>
    {decision !== 'inherit' && <label><span>Vencimento (horário de Brasília)</span>
      <input type="datetime-local" name="expiresAt" defaultValue={defaultExpiry}/><small className="admin-muted">Deixe em branco para manter a exceção sem vencimento.</small>
    </label>}
    {feature.metered && decision === 'allow' && <label><span>Limite mensal da concessão</span>
      <input type="number" name="limit" min={0} max={quantityMax} step={1} inputMode="numeric" defaultValue={rule.overrideLimit ?? ''} placeholder="Herdar limite do plano"/>
    </label>}
  </>
}

function editEntitlement(path: string, rule: AdminEntitlement, feature: AdminFeature): AdminMutation {
  const defaultExpiry = rule.expiresAt && Date.parse(rule.expiresAt) > Date.now() ? dateInputFormat.format(new Date(rule.expiresAt)).replace(' ', 'T') : ''
  return {
    title: `Acesso a ${feature.label}`, description: 'Escolha se esta organização segue a regra padrão ou recebe uma exceção.',
    submitLabel: 'Salvar acesso', path: `${path}/features/${encodeURIComponent(rule.key)}`, fields: <EntitlementFields rule={rule} feature={feature} defaultExpiry={defaultExpiry}/>,
    payload: fields => ({
      decision: fields.get('decision'), limit: quantityField(fields, 'limit'),
      expiresAt: fields.get('expiresAt') ? localDateTimeToIso(String(fields.get('expiresAt'))) : null,
    }),
  }
}

function editFlag(path: string, rule: AdminEntitlement, feature: AdminFeature): AdminMutation {
  return {
    title: `Disponibilidade de ${feature.label}`, description: 'A desativação global prevalece sobre a configuração desta organização.',
    submitLabel: 'Salvar disponibilidade', path: `${path}/flags/${encodeURIComponent(rule.key)}`,
    fields: <label><span>Modo nesta organização</span><select name="mode" defaultValue={rule.flagEnabled === null ? 'inherit' : String(rule.flagEnabled)}>
      <option value="inherit">Herdar regra global</option><option value="true">Habilitar nesta organização</option><option value="false">Desativar nesta organização</option>
    </select></label>,
    payload: fields => ({ enabled: fields.get('mode') === 'inherit' ? null : fields.get('mode') === 'true' }),
  }
}

function Usage({ usage, names }: { usage: AdminUsage[]; names: Map<string, AdminFeature> }) {
  return <section className="admin-panel" aria-labelledby="admin-org-usage">
    <div className="admin-panel-heading"><div><h2 id="admin-org-usage">Consumo</h2><p className="admin-muted">Operações por mês. O saldo acompanha o limite vigente.</p></div></div>
    {usage.length ? <ul className="admin-usage-list">{usage.map(item => <li key={`${item.periodStart}:${item.key}`}>
      <div><strong>{names.get(item.key)?.label ?? item.key}</strong><small>{periodLabel(item.periodStart)}</small></div>
      <div>{count.format(item.used)} {item.used === 1 ? 'operação' : 'operações'}{item.limit !== null && <small>Limite de {count.format(item.limit)}</small>}</div>
      {item.remaining !== null && <span>{count.format(item.remaining)} disponíveis</span>}
    </li>)}</ul> : <p className="admin-muted">Sem consumo registrado nesta organização.</p>}
  </section>
}

export default function OrganizationDetail({ id, plans, catalog, edit }: { id: string; plans: AdminPlan[]; catalog: AdminFeature[]; edit: (mutation: AdminMutation) => void }) {
  const remote = useRemote<AdminOrganizationDetail>(adminQuery(`organizations/${encodeURIComponent(id)}`))
  if (remote.error) return <ErrorState message={remote.error} retry={remote.reload}/>
  if (!remote.data) return <LoadingState/>
  const { organization, entitlements, usage, audit } = remote.data
  const names = new Map(catalog.map(feature => [feature.key, feature]))
  const implementedEntitlements = entitlements.filter(rule => names.get(rule.key)?.implemented)
  const plan = plans.find(item => item.code === organization.planCode)
  const path = `/organizations/${encodeURIComponent(organization.id)}`
  const statusVerb = organization.active ? 'Suspender' : 'Reativar'

  return <div className="admin-content">
    <Link className="button button-secondary admin-back" to="/admin?section=organizations"><ArrowLeft size={16} aria-hidden="true"/> Organizações</Link>
    <section className="admin-panel admin-org-summary" aria-labelledby="admin-org-name">
      <div className="admin-panel-heading"><div><h2 id="admin-org-name">{organization.name}</h2>
        <p className="admin-muted">Criada em {dateLabel(organization.createdAt)} · Última atividade {dateLabel(organization.lastActivityAt)}</p>
      </div><StateLabel active={organization.active}>{organization.active ? 'Ativa' : 'Suspensa'}</StateLabel></div>
      <div className="admin-org-actions">
        <div><strong>{organization.betaTester?'Beta Tester':'Plano '+(plan?.name ?? organization.planCode)}</strong><p className="admin-muted">{organization.betaTester?'Beta Privada':sourceLabel(organization.planSource)}{organization.platformOwnerOrganization && ' · Organização do administrador'}</p></div>
        <div className="admin-actions">
          <Link className="button button-secondary" to={`/admin?section=users&org=${encodeURIComponent(organization.id)}`}><UserRound size={16} aria-hidden="true"/> Usuários ({count.format(organization.userCount)})</Link>
          {!organization.betaTester&&<button className="button button-primary" type="button" onClick={() => edit({
            title: 'Atribuir plano', description: `Altere o plano comercial de ${organization.name}. A origem será registrada como atribuição manual.`,
            submitLabel: 'Atribuir plano', path: `${path}/plan`, fields: <label><span>Plano da organização</span><select name="planCode" required defaultValue={organization.planCode}>
              {plans.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select></label>, payload: fields => ({ planCode: fields.get('planCode') }),
          })}>Atribuir plano</button>}
          {!organization.platformOwnerOrganization && <button className={`button ${organization.active ? 'button-danger-ghost' : 'button-secondary'}`} type="button" onClick={() => edit({
            title: `${statusVerb} organização`, description: organization.active ? `As contas de ${organization.name} perderão acesso até a reativação.` : `As contas ativas de ${organization.name} poderão acessar novamente.`,
            submitLabel: `${statusVerb} organização`, path: `${path}/status`, dangerous: organization.active, payload: () => ({ active: !organization.active }),
          })}>{statusVerb}</button>}
        </div>
      </div>
    </section>
    <section className="admin-panel" aria-labelledby="admin-org-access">
      <div className="admin-panel-heading"><div><h2 id="admin-org-access">Acesso por recurso</h2><p className="admin-muted">A autorização efetiva considera plano, exceções e disponibilidade.</p></div></div>
      {!implementedEntitlements.length ? <EmptyState title="Sem recursos cadastrados" text="O acesso efetivo aparece aqui quando o catálogo estiver disponível."/> :
        <ul className="admin-catalog-list">{implementedEntitlements.map(rule => {
          const feature = names.get(rule.key)
          if (!feature) return null
          return <li className="admin-catalog-row admin-entitlement" key={rule.key}>
            <div className="admin-entitlement-info"><strong>{feature.label}</strong>
              <div className="admin-entitlement-meta"><StateLabel active={rule.allowed}>{rule.allowed ? 'Liberado' : 'Indisponível'}</StateLabel>
                <small>{sourceLabel(rule.source)}{rule.limit !== null && ` · ${count.format(rule.limit)} / mês`}</small></div>
              {(rule.decision || rule.flagEnabled !== null) && <div className="admin-entitlement-overrides">
                {rule.decision && <small>{decisionNames[rule.decision]}{rule.expiresAt && ` · até ${dateLabel(rule.expiresAt)}`}</small>}
                {rule.flagEnabled !== null && <small>Regra operacional local · {rule.flagEnabled ? 'Habilitado' : 'Desativado'}</small>}
              </div>}
            </div>
            <div className="admin-actions">
              {(rule.managed ?? feature.premium) && <button type="button" className="button button-secondary" aria-label={`Gerenciar acesso a ${feature.label}`}
                onClick={() => edit(editEntitlement(path, rule, feature))}>Acesso</button>}
              {!feature.key.endsWith('.basic') && <button type="button" className="button button-secondary" aria-label={`Configurar disponibilidade de ${feature.label}`}
                onClick={() => edit(editFlag(path, rule, feature))}><SlidersHorizontal size={15} aria-hidden="true"/> Disponibilidade</button>}
            </div>
          </li>
        })}</ul>}
    </section>
    <Usage usage={usage} names={names}/>
    <section className="admin-panel" aria-labelledby="admin-org-audit">
      <div className="admin-panel-heading"><h2 id="admin-org-audit">Histórico administrativo recente</h2><Link className="text-button" to={`/admin?section=audit&org=${encodeURIComponent(organization.id)}`}>Ver auditoria</Link></div>
      <AuditEntries items={audit}/>
    </section>
  </div>
}
