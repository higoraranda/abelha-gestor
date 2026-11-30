import { FlaskConical, Pencil, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { EmptyState } from '@/components/ui/DataState'
import { count, quantityField, quantityMax, type AdminFeature, type AdminPlan } from '@/lib/platformAdmin'
import { StateLabel, type AdminMutation } from './AdminControls'

function PlanFields({ plan, catalog }: { plan: AdminPlan; catalog: AdminFeature[] }) {
  const [selected, setSelected] = useState(() => new Set(plan.features.map(item => item.key)))
  const limits = new Map(plan.features.map(item => [item.key, item.limit]))
  return <>
    <label><span>Descrição do plano</span><textarea name="description" required maxLength={500} rows={3} defaultValue={plan.description}/></label>
    <fieldset className="admin-plan-fields"><legend>Recursos e limites mensais</legend>
      <p className="admin-muted">Campo vazio indica recurso sem limite configurado.</p>
      {catalog.filter(feature => feature.implemented).map(feature => {
        const basic = feature.key.endsWith('.basic')
        const included = basic || selected.has(feature.key)
        return <div className="admin-plan-field" key={feature.key}>
          {basic && <input type="hidden" name="features" value={feature.key}/>}
          <label className="admin-check"><input type="checkbox" name="features" value={feature.key} checked={included} disabled={basic}
            onChange={event => {
              const checked = event.target.checked
              setSelected(previous => {
                const next = new Set(previous)
                if (checked) next.add(feature.key)
                else next.delete(feature.key)
                return next
              })
            }}/><span>{feature.label}</span></label>
          {feature.metered && <label className="admin-plan-limit"><span className="sr-only">Limite mensal de {feature.label}</span>
            <input type="number" name={`limit.${feature.key}`} defaultValue={limits.get(feature.key) ?? ''} min={0} max={quantityMax} step={1}
              inputMode="numeric" placeholder="Sem limite" disabled={!included}/></label>}
        </div>
      })}
    </fieldset>
  </>
}

export function PlanCatalog({ plans, catalog, edit }: { plans: AdminPlan[]; catalog: AdminFeature[]; edit: (mutation: AdminMutation) => void }) {
  const features = new Map(catalog.map(feature => [feature.key, feature]))
  return plans.length ? <div className="admin-plan-grid">
    {plans.map(plan => <article className="admin-panel admin-plan" key={plan.code}>
      <div className="admin-panel-heading"><div><h2>{plan.name}</h2><p className="admin-muted">{plan.description}</p></div>
        <button className="button button-secondary" type="button" onClick={() => edit({
          title: `Editar plano ${plan.name}`, description: 'A alteração vale para as organizações que usam este plano.', submitLabel: 'Salvar plano',
          path: `/plans/${encodeURIComponent(plan.code)}`, fields: <PlanFields plan={plan} catalog={catalog}/>,
          payload: fields => ({ description: String(fields.get('description') ?? '').trim(), features: fields.getAll('features').map(value => {
            const key = String(value)
            return { key, limit: quantityField(fields, `limit.${key}`) }
          }) }),
        })}><Pencil size={15} aria-hidden="true"/> Editar<span className="sr-only"> {plan.name}</span></button></div>
      <ul className="admin-rule-list" aria-label={`Recursos do plano ${plan.name}`}>
        {plan.features.map(({ key, limit }) => <li key={key}><span>{features.get(key)?.label ?? key}</span>{features.get(key)?.metered && <span className="admin-muted">{limit === null ? 'Sem limite' : `${count.format(limit)} / mês`}</span>}</li>)}
      </ul>
    </article>)}
  </div> : <EmptyState title="Sem planos cadastrados" text="Os planos configurados aparecem aqui."/>
}

export function FeatureCatalog({ catalog, edit }: { catalog: AdminFeature[]; edit: (mutation: AdminMutation) => void }) {
  const implemented = catalog.filter(feature => feature.implemented)
  const future = catalog.filter(feature => !feature.implemented)
  return <div className="admin-content">
    <section className="admin-panel" aria-labelledby="admin-implemented-features">
      <div className="admin-panel-heading"><div><h2 id="admin-implemented-features">Disponibilidade global</h2><p className="admin-muted">A desativação global prevalece sobre os planos e as liberações.</p></div></div>
      {!implemented.length ? <EmptyState title="Sem recursos cadastrados" text="Os controles aparecem quando o catálogo estiver disponível."/> :
        <ul className="admin-catalog-list">{implemented.map(feature => <li className="admin-catalog-row" key={feature.key}>
          <div><strong>{feature.label}</strong><p className="admin-muted">{feature.description}</p><code>{feature.key}</code></div>
          <StateLabel active={feature.enabled}>{feature.enabled ? (feature.mode === 'selective' ? 'Seletivo' : 'Habilitado') : 'Desativado'}</StateLabel>
          {!feature.key.endsWith('.basic') && <button type="button" className="button button-secondary" onClick={() => edit({
            title: `Configurar ${feature.label}`, description: 'Defina a disponibilidade do recurso para a plataforma.',
            submitLabel: 'Salvar disponibilidade', path: `/features/${encodeURIComponent(feature.key)}`,
            fields: <label><span>Modo operacional</span><select name="mode" defaultValue={feature.enabled ? feature.mode : 'disabled'}>
              <option value="global">Habilitado globalmente</option><option value="selective">Seletivo por organização</option><option value="disabled">Desativado globalmente</option>
            </select></label>,
            payload: fields => ({ enabled: fields.get('mode') !== 'disabled', mode: fields.get('mode') === 'selective' ? 'selective' : 'global' }),
          })}><SlidersHorizontal size={15} aria-hidden="true"/> Configurar<span className="sr-only"> {feature.label}</span></button>}
        </li>)}</ul>}
    </section>
    {future.length > 0 && <details className="admin-panel admin-future">
      <summary><FlaskConical size={18} aria-hidden="true"/> Recursos reservados para versões futuras</summary>
      <ul className="admin-rule-list">{future.map(feature => <li key={feature.key}><span>{feature.label}</span><span className="admin-muted">Indisponível</span></li>)}</ul>
    </details>}
  </div>
}
