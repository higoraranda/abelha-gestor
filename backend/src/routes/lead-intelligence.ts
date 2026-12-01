import type { Request, Router, Response } from 'express'
import { endpoint } from './personal'
import type { Database } from '../services/platform-db'
import { InputError, hash, text, uuid } from '../services/personal'
import { approach, leadIdentity, legacyLeadIdentity, manualLead, scoreLead, searchInput, searchScope, type Opportunity, type SearchInput } from '../services/lead-intelligence'
import { recordSaasUsage, resolveSaasAccess } from '../services/saas'
import { searchLeads } from '../services/leads'
import { importCandidate } from '../services/lead-candidates'
import { budgets, researchLeads, type ResearchProvider } from '../services/lead-research'

const feature = {
  advanced: 'prospecting.advanced', local: 'prospecting.local_search',
  smart: 'prospecting.smart_search', external: 'prospecting.external_query',
  approach: 'prospecting.approach',
}
const quota: Record<string, number> = {
  [feature.local]: 30, [feature.smart]: 20, [feature.external]: 90, [feature.approach]: 60,
}

const overpass = {
  id: 'overpass',
  enabled: () => process.env.ABELHA_LEADS_OVERPASS_ENABLED === 'true',
  async collect(org: string, criteria: SearchInput, signal: AbortSignal, reserve: () => Promise<void>) {
    const result = await searchLeads(org, criteria.niche, [criteria.city, criteria.state].join(', '), criteria.limit,
      fetch, signal, { singleEndpoint: true, reserve })
    const items: Opportunity[] = result.items
      .filter(row => !criteria.onlyContact || row.website || row.phone)
      .map(row => ({
        name: row.name, address: row.address ?? '', website: row.website, phone: row.phone,
        source: row.source, sourceKey: row.source_key, sourceUrl: row.source_url,
        checkedAt: row.queried_at, evidence: [],
      }))
    const partial = (criteria.newOnly || criteria.onlyContact) && result.items.length === criteria.limit
    return { items, partial }
  },
}

async function access(tx: Database, req: Request, ...keys: string[]) {
  if (!req.user) throw new InputError('Não autorizado.', 401)
  const { features } = await resolveSaasAccess(tx, req.user)
  for (const key of [feature.advanced, ...keys]) {
    if (!features[key]?.allowed) throw new InputError('Este recurso de prospecção está indisponível para sua organização.', 403)
  }
  return features
}

async function reserveQuery(db: Database, req: Request, id: string, modeFeature: string, provider: ResearchProvider, step: string) {
  const {limit,intervalMs,monthly}=budgets[provider]
  await db.transaction(async tx => {
    const features = await access(tx, req, modeFeature, feature.external)
    const reserved = await recordSaasUsage(tx, req.organizationId!, feature.external, id+':'+step, provider,
      Math.min(quota[feature.external], features[feature.external].limit ?? Infinity))
    if (!reserved) throw new InputError('Consulta já reservada.', 409)
    const [budget] = await tx.query(`
      INSERT INTO lead_provider_budget(provider,day,quantity,last_reserved_at)
      VALUES($1,date_trunc(CASE WHEN $4::boolean THEN 'month' ELSE 'day' END,now() AT TIME ZONE 'UTC')::date,1,now())
      ON CONFLICT(provider) DO UPDATE SET day=EXCLUDED.day,
        quantity=CASE WHEN lead_provider_budget.day=EXCLUDED.day THEN lead_provider_budget.quantity+1 ELSE 1 END,
        last_reserved_at=EXCLUDED.last_reserved_at
      WHERE lead_provider_budget.last_reserved_at <= now()-$3::int*interval '1 millisecond'
        AND (lead_provider_budget.day<EXCLUDED.day OR lead_provider_budget.quantity<$2::int)
      RETURNING quantity`, [provider,limit,intervalMs,monthly])
    if (!budget) throw new InputError('A fonte atingiu o limite interno de consultas. Tente novamente mais tarde.', 429)
  })
}

type SearchRow = { id: string; scope_key: string; criteria: SearchInput; status: string; detail: string | null }
type ItemRow = { id: string; search_id: string; identity_key: string; scope_key: string; criteria: SearchInput; data: Opportunity; outreach: unknown; client_id: string | null; score: unknown }
const runColumns = 'id,scope_key,criteria,CASE WHEN status=\'running\' AND created_at < now()-interval \'2 minutes\' THEN \'failed\' ELSE status END AS status,detail,created_at'

async function getSearch(db: Database, org: string, id: string) {
  const [run] = await db.query<SearchRow>('SELECT '+runColumns+' FROM lead_searches WHERE organization_id=$1 AND id=$2', [org, id])
  if (!run) throw new InputError('Pesquisa não encontrada.', 404)
  const items = await db.query(`
    SELECT r.id,r.data,r.score,r.outreach,COALESCE(r.client_id,imported.client_id,legacy.client_id) AS client_id,f.decision,f.reason
    FROM lead_search_results r
    LEFT JOIN lead_feedback f ON (f.organization_id,f.scope_key,f.identity_key)=(r.organization_id,$3,r.identity_key)
    LEFT JOIN crm_lead_candidates imported ON imported.organization_id=r.organization_id AND imported.source='Busca Lead' AND imported.source_key=r.identity_key
    LEFT JOIN crm_lead_candidates legacy ON legacy.organization_id=r.organization_id AND legacy.source='OpenStreetMap'
      AND r.data->>'source'='OpenStreetMap' AND legacy.source_key=r.data->>'sourceKey'
    WHERE r.organization_id=$1 AND r.search_id=$2 ORDER BY r.data->>'name',r.id`, [org, id, run.scope_key])
  return { ...run, items }
}

async function getItem(db: Database, org: string, id: string) {
  const [item] = await db.query<ItemRow>(`
    SELECT r.*,s.scope_key,s.criteria FROM lead_search_results r JOIN lead_searches s
      ON (s.organization_id,s.id)=(r.organization_id,r.search_id)
    WHERE r.organization_id=$1 AND r.id=$2 FOR UPDATE OF r`, [org, id])
  if (!item) throw new InputError('Oportunidade não encontrada.', 404)
  return item
}

async function storeResult(tx: Database, org: string, run: string, criteria: SearchInput, data: Opportunity) {
  let identity = leadIdentity(data, criteria)
  const previous=legacyLeadIdentity(data,criteria)
  if(previous!==identity){
    const [known]=await tx.query(`SELECT 1 FROM lead_search_results WHERE organization_id=$1 AND identity_key=$2
      UNION ALL SELECT 1 FROM crm_lead_candidates WHERE organization_id=$1 AND source='Busca Lead' AND source_key=$2 LIMIT 1`,[org,previous])
    if(known)identity=previous
  }
  const [hidden] = await tx.query(`
    SELECT 1 FROM lead_feedback WHERE organization_id=$1 AND scope_key=$2 AND identity_key=$3 AND decision='dismissed'
    UNION ALL SELECT 1 FROM lead_search_results r JOIN lead_searches s ON (s.organization_id,s.id)=(r.organization_id,r.search_id)
    WHERE $4 AND r.organization_id=$1 AND s.scope_key=$2 AND r.identity_key=$3 AND s.id<>$5 LIMIT 1`,
    [org, searchScope(criteria), identity, criteria.newOnly, run])
  if (hidden) return false
  const score = criteria.mode === 'smart' ? scoreLead(data, criteria.service) : null
  await tx.query(`
    INSERT INTO lead_search_results(organization_id,search_id,identity_key,data,score)
    VALUES($1,$2,$3,$4::text::jsonb,$5::text::jsonb)
    ON CONFLICT(organization_id,search_id,identity_key) DO UPDATE SET data=EXCLUDED.data,score=EXCLUDED.score,outreach=NULL
    WHERE lead_search_results.data - 'checkedAt' <> EXCLUDED.data - 'checkedAt'`,
    [org, run, identity, JSON.stringify(data), JSON.stringify(score)])
  return true
}

function watchDisconnect(res: Response) {
  const controller = new AbortController()
  const close = () => { if (!res.writableEnded) controller.abort() }
  res.once('close', close)
  return { signal: controller.signal, release: () => res.off('close', close) }
}

export function registerLeadIntelligence(router: Router, db: Database) {
  router.get('/intelligence/availability', endpoint(async (req, res) => {
    const features = await access(db, req)
    const geoapify=Boolean(process.env.ABELHA_GEOAPIFY_API_KEY?.trim())
    const exa=Boolean(process.env.ABELHA_EXA_API_KEY?.trim())
    res.json({ local: Boolean((geoapify||exa||overpass.enabled()) && features[feature.local]?.allowed && features[feature.external]?.allowed),
      localSource: geoapify?(exa?'Geoapify e Exa':'Geoapify'):exa?'Exa':'OpenStreetMap', smart: Boolean(exa && features[feature.smart]?.allowed && features[feature.external]?.allowed),
      approach: Boolean(features[feature.approach]?.allowed) })
  }))
  router.get('/intelligence/history', endpoint(async (req, res) => {
    await access(db, req)
    res.json(await db.query('SELECT '+runColumns+' FROM lead_searches WHERE organization_id=$1 ORDER BY created_at DESC,id DESC LIMIT 40', [req.organizationId!]))
  }))
  router.get('/intelligence/history/:id', endpoint(async (req, res) => {
    await access(db, req)
    res.json(await getSearch(db, req.organizationId!, uuid(req.params.id)))
  }))
  router.get('/intelligence/results/:id/quote-context', endpoint(async (req, res) => {
    await access(db, req, 'commercial.calculator')
    const [row] = await db.query(`
      SELECT c.id AS client_id,COALESCE(c.name,r.data->>'name') AS client_name,s.criteria->>'service' AS service,
        r.data->>'sourceUrl' AS source_url,r.data->'evidence'->0->>'fact' AS observation
      FROM lead_search_results r JOIN lead_searches s ON (s.organization_id,s.id)=(r.organization_id,r.search_id)
      JOIN clients c ON c.organization_id=r.organization_id AND c.id=COALESCE(r.client_id,(
        SELECT client_id FROM crm_lead_candidates WHERE organization_id=r.organization_id AND source='Busca Lead' AND source_key=r.identity_key
      ),(
        SELECT client_id FROM crm_lead_candidates WHERE organization_id=r.organization_id AND source='OpenStreetMap'
          AND r.data->>'source'='OpenStreetMap' AND source_key=r.data->>'sourceKey'
      ))
      WHERE r.organization_id=$1 AND r.id=$2`, [req.organizationId!, uuid(req.params.id)])
    if (!row) throw new InputError('Importe a oportunidade antes de abrir um orçamento.', 404)
    res.json(row)
  }))
  router.post('/intelligence/search', endpoint(async (req, res) => {
    await access(db, req)
    const criteria = searchInput(req.body)
    const geoKey=process.env.ABELHA_GEOAPIFY_API_KEY?.trim()
    const exaKey=process.env.ABELHA_EXA_API_KEY?.trim()
    const isSmart=criteria.mode==='smart',modeFeature=isSmart?feature.smart:feature.local
    if (isSmart ? !exaKey : !geoKey&&!exaKey&&!overpass.enabled()) {
      throw new InputError('A pesquisa automática está indisponível. Registre oportunidades com uma fonte pública.', 503)
    }
    await access(db, req, modeFeature, feature.external)
    const id = uuid(req.body.id), org = req.organizationId!
    const work = watchDisconnect(res)
    try {
      const claimed = await db.transaction(async tx => {
        const features = await access(tx, req, modeFeature, feature.external)
        const [run] = await tx.query(`
          INSERT INTO lead_searches(organization_id,id,scope_key,criteria,status) VALUES($1,$2,$3,$4::text::jsonb,'running')
          ON CONFLICT(organization_id,id) DO NOTHING RETURNING id`, [org, id, searchScope(criteria), JSON.stringify(criteria)])
        const reserved = await recordSaasUsage(tx, org, modeFeature, id, hash(JSON.stringify(criteria)), Math.min(quota[modeFeature], features[modeFeature].limit ?? Infinity))
        if (Boolean(run) !== reserved) throw new InputError('A operação já foi usada em outra modalidade.', 409)
        return Boolean(run)
      })
      if (claimed) {
        try {
          const reserve = (provider:ResearchProvider,step:string) => reserveQuery(db, req, id, modeFeature, provider, step)
          const progress = async (detail:string) => {
            if(work.signal.aborted)return
            await db.query("UPDATE lead_searches SET detail=$3 WHERE organization_id=$1 AND id=$2 AND status='running'", [org,id,detail])
          }
          const research = {signal:AbortSignal.any([work.signal,AbortSignal.timeout(18_000)]),reserve,progress}
          const found = geoKey||exaKey ? await researchLeads(criteria,{geoapify:geoKey,exa:exaKey},research)
            : { ...await overpass.collect(org,criteria,work.signal,()=>reserve('overpass','places')),detail:null }
          work.signal.throwIfAborted()
          await db.transaction(async tx => {
            await access(tx, req, modeFeature, feature.external)
            let stored=0
            const seen=new Set<string>()
            for (const item of found.items) {
              const identity=leadIdentity(item,criteria)
              if(seen.has(identity))continue
              seen.add(identity)
              if(await storeResult(tx,org,id,criteria,item))stored++
              if(stored>=criteria.limit)break
            }
            await tx.query('UPDATE lead_searches SET status=$3,detail=$4 WHERE organization_id=$1 AND id=$2',
              [org, id, found.partial ? 'partial' : 'complete', found.detail])
          })
        } catch (error) {
          await db.query('UPDATE lead_searches SET status=$3,detail=$4 WHERE organization_id=$1 AND id=$2',
            [org, id, work.signal.aborted ? 'cancelled' : 'failed', work.signal.aborted ? null :
              error instanceof InputError ? error.message : 'A fonte externa não respondeu.'])
        }
      }
      if (!work.signal.aborted) {
        await access(db, req)
        res.json(await getSearch(db, org, id))
      }
    } catch (error) {
      if (!work.signal.aborted) throw error
    } finally {
      work.release()
    }
  }))
  router.post('/intelligence/manual', endpoint(async (req, res) => {
    await access(db, req)
    const org = req.organizationId!, id = uuid(req.body.id)
    const criteria = { ...searchInput(req.body.criteria), newOnly: false }
    const lead = manualLead(req.body.lead ?? {})
    await db.transaction(async tx => {
      await access(tx, req)
      const [run] = await tx.query(`
        INSERT INTO lead_searches(organization_id,id,scope_key,criteria,status) VALUES($1,$2,$3,$4::text::jsonb,'complete')
        ON CONFLICT(organization_id,id) DO UPDATE SET criteria=lead_searches.criteria
        WHERE lead_searches.criteria=EXCLUDED.criteria AND lead_searches.status='complete' RETURNING id`,
        [org, id, searchScope(criteria), JSON.stringify(criteria)])
      if (!run) throw new InputError('A pesquisa possui critérios diferentes ou ainda está em execução.', 409)
      const [count] = await tx.query(`SELECT count(*)::int AS quantity FROM lead_search_results
        WHERE organization_id=$1 AND search_id=$2 AND identity_key<>$3`, [org, id, leadIdentity(lead, criteria)])
      if (count.quantity >= criteria.limit) throw new InputError('Esta pesquisa atingiu o máximo de oportunidades.', 409)
      await storeResult(tx, org, id, criteria, lead)
    })
    res.status(201).json(await getSearch(db, org, id))
  }))
  router.patch('/intelligence/results/:id/feedback', endpoint(async (req, res) => {
    await access(db, req)
    const org = req.organizationId!
    const decision = req.body.decision
    if (decision !== null && decision !== 'favorite' && decision !== 'dismissed') throw new InputError('Escolha uma ação válida.')
    const reason = decision === 'dismissed' ? text(req.body.reason, 360) : ''
    await db.transaction(async tx => {
      await access(tx, req)
      const item = await getItem(tx, org, uuid(req.params.id))
      await tx.query(`
        INSERT INTO lead_feedback(organization_id,scope_key,identity_key,decision,reason) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(organization_id,scope_key,identity_key) DO UPDATE SET decision=EXCLUDED.decision,reason=EXCLUDED.reason`,
        [org, item.scope_key, item.identity_key, decision, reason])
    })
    res.json({ decision, reason })
  }))
  router.post('/intelligence/results/:id/approach', endpoint(async (req, res) => {
    const org = req.organizationId!, id = uuid(req.params.id)
    const draft = await db.transaction(async tx => {
      const features = await access(tx, req, feature.approach)
      const item = await getItem(tx, org, id)
      const outreach = approach(item.data, item.criteria.service)
      if (item.outreach) return item.outreach
      const fingerprint = hash(JSON.stringify(outreach))
      await recordSaasUsage(tx, org, feature.approach, id + ':' + fingerprint, fingerprint,
        Math.min(quota[feature.approach], features[feature.approach].limit ?? Infinity))
      await tx.query('UPDATE lead_search_results SET outreach=$3::text::jsonb WHERE organization_id=$1 AND id=$2', [org, id, JSON.stringify(outreach)])
      return outreach
    })
    res.json(draft)
  }))
  router.post('/intelligence/import', endpoint(async (req, res) => {
    await access(db, req)
    const org = req.organizationId!
    if (!Array.isArray(req.body.ids) || !req.body.ids.length || req.body.ids.length > 20) throw new InputError('Selecione de 1 a 20 oportunidades.')
    const ids = [...new Set<string>(req.body.ids.map(uuid))].sort()
    const rows = await db.transaction(async tx => {
      await access(tx, req)
      await tx.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE', [org])
      const imported = []
      for (const id of ids) {
        const item = await getItem(tx, org, id)
        const [dismissed] = await tx.query(`
          SELECT 1 FROM lead_feedback WHERE organization_id=$1 AND scope_key=$2 AND identity_key=$3 AND decision='dismissed'`,
          [org, item.scope_key, item.identity_key])
        if (dismissed) throw new InputError('Restaure a oportunidade descartada antes de importar.', 409)
        if (item.client_id) {
          imported.push({ id, client_id: item.client_id, reused: true })
          continue
        }
        const data = { ...item.data, source_url: item.data.sourceUrl, original_source: item.data.source, score: item.score,
          service: item.criteria.service, outreach: item.outreach, search_id: item.search_id,
          phone: item.data.source === 'Pesquisa manual' ? item.data.phone : null }
        const [legacy] = item.data.source === 'OpenStreetMap' ? await tx.query(`
          SELECT client_id FROM crm_lead_candidates WHERE organization_id=$1 AND source='OpenStreetMap' AND source_key=$2 AND client_id IS NOT NULL`,
          [org, item.data.sourceKey]) : []
        await tx.query(`
          INSERT INTO crm_lead_candidates(organization_id,source,source_key,data,client_id,reviewed_at)
          VALUES($1,'Busca Lead',$2,$3::text::jsonb,$4,now()) ON CONFLICT(organization_id,source,source_key) DO NOTHING`,
          [org, item.identity_key, JSON.stringify(data), legacy?.client_id ?? null])
        const [candidate] = await tx.query(`SELECT * FROM crm_lead_candidates WHERE organization_id=$1 AND source='Busca Lead' AND source_key=$2 FOR UPDATE`,
          [org, item.identity_key])
        const client = await importCandidate(tx, org, candidate)
        await tx.query('UPDATE lead_search_results SET client_id=$3 WHERE organization_id=$1 AND id=$2', [org, id, client.client_id])
        imported.push({ id, ...client })
      }
      return imported
    })
    res.status(201).json(rows)
  }))
}
