import type { Request, Router } from 'express'
import type { Database } from '../services/platform-db'
import { InputError, hash, text, uuid } from '../services/personal'
import { recordSaasUsage, resolveSaasAccess } from '../services/saas'
import { advanceSequence, approachChannels, approachPurposes, cadenceOffsets, diagnose, draftApproach, initialCadence, leadMagnet, priority, salesPreparation, tones, type Sequence } from '../services/growth'
import type { Opportunity } from '../services/lead-intelligence'
import { endpoint } from './personal'

const base = 'growth.outreach'
const sequences = 'growth.email_sequences'
const magnets = 'growth.lead_magnets'
const maximum: Record<string, number> = { [base]: 120, [sequences]: 100, [magnets]: 60 }
const kinds = ['profile','sequence','playbook','objection']
const interactions = ['sent','reply','no_reply','refused','no_contact','meeting']
const sequenceActions = ['enroll','pause','resume','cancel','reschedule']
const planActions = ['plan_complete','plan_dismiss','plan_schedule']
const documentKinds = ['approach','magnet','sales']

function allowsGrowth(access: Awaited<ReturnType<typeof resolveSaasAccess>>, key = base) {
  return access.plan.code !== 'free' && access.features['crm.basic']?.allowed &&
    access.features[base]?.allowed && access.features[key]?.allowed
}

export async function growthAgendaUser(db: Database, user: Request['user']) {
  return user?.role === 'owner' && allowsGrowth(await resolveSaasAccess(db,user)) ? user.userId : null
}

export async function growthAccess(db: Database, user: Request['user'], key = base) {
  if (!user) throw new InputError('Não autorizado.', 401)
  const access = await resolveSaasAccess(db, user)
  if (user.role !== 'owner' || !allowsGrowth(access,key)) {
    throw new InputError('Abelha Growth indisponível para esta conta.', 403)
  }
  return { org: user.organizationId, user: user.userId, limit: Math.min(maximum[key], access.features[key].limit ?? Infinity), features: access.features }
}

type Scope = Pick<Awaited<ReturnType<typeof growthAccess>>, 'org' | 'user'>
const scoped = ({ org, user }: Scope) => [org, user]
const required = (value: unknown, allowed: readonly string[]) => {
  if (typeof value !== 'string' || !allowed.includes(value)) throw new InputError('Opção inválida.')
  return value
}

const recentDisposition = `LEFT JOIN LATERAL (
  SELECT e.kind FROM growth_events e
  WHERE (e.organization_id,e.user_id,e.opportunity_id)=(g.organization_id,g.user_id,g.opportunity_id)
    AND e.kind IN ('reply','meeting','refused') ORDER BY e.at DESC,e.id DESC LIMIT 1
) disposition ON true`

function futureDate(value: unknown, now: string) {
  const dueAt = text(value,32)
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(dueAt) ||
      !Number.isFinite(Date.parse(dueAt)) || new Date(dueAt).toISOString() !== dueAt || dueAt <= now) {
    throw new InputError('Informe um prazo futuro.')
  }
  return dueAt
}

function payload(value: unknown): Record<string,unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new InputError('Informe dados válidos.')
  return value as Record<string,unknown>
}

async function template(db: Database, scope: Scope, kind: string, id: unknown) {
  const [row] = await db.query('SELECT id,name,data,revision FROM growth_templates WHERE organization_id=$1 AND user_id=$2 AND id=$3 AND kind=$4',
    [...scoped(scope), uuid(id), kind])
  if (!row) throw new InputError('Modelo não encontrado.', 404)
  return row
}

async function templateData(db: Database, scope: Scope, kind: string, raw: Record<string, unknown>) {
  if (kind === 'sequence') {
    const offsets = cadenceOffsets(raw.offsets)
    if (!Array.isArray(raw.messages) || raw.messages.length !== offsets.length) throw new InputError('Informe uma orientação para cada etapa.')
    return { offsets, messages: raw.messages.map(line => text(line, 500)) }
  }
  if (kind === 'profile') {
    const serviceId = raw.serviceId ? uuid(raw.serviceId) : null
    if (serviceId && !(await db.query('SELECT 1 FROM catalog_items WHERE organization_id=$1 AND id=$2 AND item_type=\'service\' AND active', [scope.org, serviceId])).length) {
      throw new InputError('Serviço não encontrado.', 404)
    }
    const fields = ['niche','city','state','region','service','profile','needs','advantages','evidence','disqualification','channels','objective']
    return { serviceId, ...Object.fromEntries(fields.map(key => [key,text(raw[key] ?? '', key === 'state' ? 2 : 800, !['niche','service'].includes(key))])) }
  }
  if (kind === 'objection') return { response: text(raw.response, 1800) }
  const refs: Record<string, string | null> = {}
  for (const [key, type] of [['profileId','profile'],['sequenceId','sequence'],['objectionId','objection']]) {
    refs[key] = raw[key] ? (await template(db, scope, type, raw[key])).id : null
  }
  return {
    ...refs, tone: required(raw.tone, tones), questions: text(raw.questions ?? '', 1600, true),
    arguments: text(raw.arguments ?? '', 1600, true), magnet: text(raw.magnet ?? '', 100, true),
  }
}

export async function growthOpportunity(db: Database, scope: Scope, id: string, lock = false) {
  const [row] = await db.query(`
    SELECT o.id,o.title,o.description,o.stage,o.created_at,o.updated_at,o.client_id,c.name AS client_name,
      g.profile_id,g.lead_id,g.sequence,g.strategy,p.data AS profile,l.data AS lead,
      g.manual_priority,g.commercial_note,g.commercial_service,
      CASE WHEN g.plan_updated_at >= o.updated_at THEN g.plan_state END AS plan_state,
      r.id AS reminder_id,r.due_at,COALESCE(disposition.kind='refused',false) AS refused,
      b.client_id IS NOT NULL AS blocked
    FROM opportunities o JOIN clients c ON (c.organization_id,c.id)=(o.organization_id,o.client_id)
    LEFT JOIN growth_opportunities g ON (g.organization_id,g.user_id,g.opportunity_id)=(o.organization_id,$2,o.id)
    LEFT JOIN growth_templates p ON (p.organization_id,p.user_id,p.id)=(g.organization_id,g.user_id,g.profile_id)
    LEFT JOIN lead_search_results l ON (l.organization_id,l.id)=(g.organization_id,g.lead_id)
    LEFT JOIN growth_contact_blocks b ON (b.organization_id,b.client_id)=(o.organization_id,o.client_id)
    LEFT JOIN reminders r ON (r.organization_id,r.growth_user_id,r.linked_id)=(o.organization_id,$2,o.id)
      AND r.linked_type='growth' AND NOT r.completed
    ${recentDisposition}
    WHERE o.organization_id=$1 AND o.id=$3` + (lock ? ' FOR UPDATE OF o' : ''), [...scoped(scope), id])
  if (!row) throw new InputError('Oportunidade não encontrada.', 404)
  return row
}

async function setReminder(db: Database, scope: Scope, row: Record<string, any>, dueAt: string | null) {
  if (!dueAt) {
    await db.query("UPDATE reminders SET completed=true WHERE organization_id=$1 AND growth_user_id=$2 AND linked_type='growth' AND linked_id=$3 AND NOT completed", [...scoped(scope),row.id])
    return
  }
  await db.query(`INSERT INTO reminders(organization_id,growth_user_id,title,description,due_at,linked_type,linked_id)
    VALUES($1,$2,$3,'Abra a oportunidade no Growth para registrar o próximo contato.',$4,'growth',$5)
    ON CONFLICT(organization_id,growth_user_id,linked_id) WHERE linked_type='growth' AND linked_id IS NOT NULL
    DO UPDATE SET title=EXCLUDED.title,due_at=EXCLUDED.due_at,completed=false`,
    [...scoped(scope),('Follow-up · ' + row.title).slice(0,255),dueAt,row.id])
}

const activity = `
  SELECT o.id,o.title,o.stage,o.client_id,c.name AS client_name,g.sequence->>'status' AS sequence_status,
    r.id AS reminder_id,r.due_at, proposed.sent_at, last.kind AS last_kind,g.manual_priority,
    COALESCE(disposition.kind='refused',false) AS refused,
    CASE WHEN g.plan_updated_at >= GREATEST(o.updated_at,last.at,proposed.sent_at) THEN g.plan_state END AS plan_state,
    GREATEST(o.updated_at,last.at,proposed.sent_at) AS updated_at,
    b.client_id IS NOT NULL AS blocked
  FROM opportunities o JOIN clients c ON (c.organization_id,c.id)=(o.organization_id,o.client_id)
  LEFT JOIN growth_opportunities g ON (g.organization_id,g.user_id,g.opportunity_id)=(o.organization_id,$2,o.id)
  LEFT JOIN growth_contact_blocks b ON (b.organization_id,b.client_id)=(o.organization_id,o.client_id)
  LEFT JOIN reminders r ON (r.organization_id,r.growth_user_id,r.linked_id)=(o.organization_id,$2,o.id)
    AND r.linked_type='growth' AND NOT r.completed
  LEFT JOIN LATERAL (
    SELECT e.kind,e.at FROM growth_events e
    WHERE (e.organization_id,e.user_id,e.opportunity_id)=(g.organization_id,g.user_id,g.opportunity_id)
    AND e.kind IN ('sent','reply','no_reply','refused','no_contact','meeting') ORDER BY e.at DESC,e.id DESC LIMIT 1
  ) last ON true
  ${recentDisposition}
  LEFT JOIN LATERAL (
    SELECT max(v.sent_at) AS sent_at FROM quote_proposals p JOIN commercial_proposal_versions v
    ON (v.organization_id,v.user_id,v.proposal_id)=(p.organization_id,p.user_id,p.id)
    WHERE (p.organization_id,p.user_id,p.opportunity_id)=(o.organization_id,$2,o.id)
    AND to_jsonb(p)->>'deleted_at' IS NULL AND to_jsonb(p)->>'archived_at' IS NULL
    AND v.status='published' AND v.revoked_at IS NULL AND v.expires_at>now()
  ) proposed ON true
  WHERE o.organization_id=$1`

function dayParam(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InputError('Informe o período.')
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(+date) || date.toISOString().slice(0,10) !== value) throw new InputError('Data inválida.')
  return value
}

const period = "(at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $3::date AND $4::date"
const closedPeriod = "(at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2::date AND $3::date"
async function metrics(db: Database, scope: Scope, from: string, to: string) {
  const rows = await db.query(`
    WITH activity AS (
      SELECT id AS opportunity_id,'added' AS kind,created_at AS at FROM opportunities WHERE organization_id=$1
      UNION ALL SELECT opportunity_id,kind,at FROM growth_events WHERE organization_id=$1 AND user_id=$2 AND kind IN ('sent','reply','meeting','lost','won')
      UNION ALL SELECT id,'lost',closed_at FROM opportunities WHERE organization_id=$1 AND stage='lost'
      UNION ALL SELECT id,'won',closed_at FROM opportunities WHERE organization_id=$1 AND stage='won'
      UNION ALL SELECT p.opportunity_id,'proposal',v.sent_at FROM quote_proposals p JOIN commercial_proposal_versions v
        ON (p.organization_id,p.user_id,p.id)=(v.organization_id,v.user_id,v.proposal_id)
        WHERE p.organization_id=$1 AND p.user_id=$2 AND p.opportunity_id IS NOT NULL AND v.sent_at IS NOT NULL
          AND to_jsonb(p)->>'deleted_at' IS NULL
    )
    SELECT a.opportunity_id,array_agg(DISTINCT a.kind) AS kinds, t.data->>'niche' AS niche,
      COALESCE(NULLIF(g.commercial_service,''),t.data->>'service') AS service,g.strategy
    FROM activity a LEFT JOIN growth_opportunities g ON (g.organization_id,g.user_id,g.opportunity_id)=($1,$2,a.opportunity_id)
    LEFT JOIN growth_templates t ON (t.organization_id,t.user_id,t.id)=(g.organization_id,g.user_id,g.profile_id)
    WHERE ${period} GROUP BY a.opportunity_id,t.data,g.commercial_service,g.strategy`, [...scoped(scope),from,to])
  const [pending] = await db.query(`
    SELECT count(*)::int AS count FROM reminders r JOIN opportunities o ON (o.organization_id,o.id)=(r.organization_id,r.linked_id)
    WHERE r.organization_id=$1 AND r.growth_user_id=$2 AND r.linked_type='growth'
      AND NOT r.completed AND o.stage NOT IN ('won','lost')`, scoped(scope))
  const [pipeline] = await db.query(`
    WITH current_pipeline AS (
      SELECT stage,amount,closed_at AS at FROM opportunities WHERE organization_id=$1
    ) SELECT count(*) FILTER(WHERE stage NOT IN ('won','lost'))::int AS active,
      COALESCE(sum(amount) FILTER(WHERE stage NOT IN ('won','lost')),0) AS opportunity_value,
      count(*) FILTER(WHERE stage='won' AND ${closedPeriod})::int AS won,
      count(*) FILTER(WHERE stage='lost' AND ${closedPeriod})::int AS lost,
      COALESCE(sum(amount) FILTER(WHERE stage='won' AND ${closedPeriod}),0) AS won_value
    FROM current_pipeline`, [scope.org,from,to])
  const [proposals] = await db.query(`
    SELECT count(DISTINCT v.proposal_id) FILTER(WHERE
      (v.sent_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $3::date AND $4::date)::int AS sent,
      count(DISTINCT v.proposal_id) FILTER(WHERE v.status='accepted' AND
      (v.decided_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $3::date AND $4::date)::int AS accepted
    FROM commercial_proposal_versions v WHERE v.organization_id=$1 AND v.user_id=$2`, [...scoped(scope),from,to])
  const closed = pipeline.won + pipeline.lost
  return { rows, pending: pending.count, summary: {
    added:rows.filter(row => row.kinds.includes('added')).length,
    contacted:rows.filter(row => row.kinds.includes('sent')).length,
    active:pipeline.active, pending:pending.count, sentProposals:proposals.sent, acceptedProposals:proposals.accepted,
    conversionRate:closed ? pipeline.won / closed * 100 : null,
    opportunityValue:Number(pipeline.opportunity_value), wonValue:Number(pipeline.won_value),
  } }
}

export function registerGrowth(router: Router, db: Database) {
  router.get('/growth', endpoint(async (req,res) => {
    const scope = await growthAccess(db, req.user)
    const rows = await db.query(activity + ' ORDER BY o.updated_at DESC,o.id', scoped(scope))
    const opportunities = rows.map(row => ({ ...row, priority: priority(row as Parameters<typeof priority>[0]) }))
    res.json(opportunities.sort((a,b) => (a.priority?.order ?? 99) - (b.priority?.order ?? 99)).slice(0,200))
  }))
  router.get('/growth/metrics', endpoint(async (req,res) => {
    const scope = await growthAccess(db, req.user)
    const from = dayParam(req.query.from), to = dayParam(req.query.to)
    if (to < from || Date.parse(to)-Date.parse(from) > 366*86_400_000) throw new InputError('Escolha um período de até um ano.')
    res.json(await metrics(db, scope, from, to))
  }))
  router.get('/growth/templates', endpoint(async (req,res) => {
    const scope = await growthAccess(db, req.user)
    const { features } = scope
    const templates = await db.query(`SELECT id,kind,name,data,revision FROM growth_templates WHERE organization_id=$1 AND user_id=$2
      AND (kind<>'sequence' OR $3) ORDER BY name,id`, [...scoped(scope),features[sequences]?.allowed === true])
    const services = await db.query("SELECT id,name FROM catalog_items WHERE organization_id=$1 AND item_type='service' AND active ORDER BY name LIMIT 200", [scope.org])
    res.json({ templates, services, sequences: features[sequences]?.allowed === true, magnets: features[magnets]?.allowed === true })
  }))
  router.post('/growth/templates', endpoint(async (req,res) => {
    await growthAccess(db,req.user)
    const kind = required(req.body?.kind,kinds), id = uuid(req.body?.id), name = text(req.body?.name,120)
    const version = req.body?.revision
    if (!Number.isInteger(version) || version < 0) throw new InputError('Revisão inválida.')
    const saved = await db.transaction(async tx => {
      const scope = await growthAccess(tx, req.user, kind === 'sequence' ? sequences : base)
      const data = JSON.stringify(await templateData(tx,scope,kind,payload(req.body?.data ?? {})))
      const [row] = await tx.query(`INSERT INTO growth_templates(organization_id,user_id,id,kind,name,data)
        SELECT $1,$2,$3,$4,$5,$6::text::jsonb WHERE $7::integer=0 OR EXISTS(
          SELECT 1 FROM growth_templates WHERE organization_id=$1 AND user_id=$2 AND id=$3 AND kind=$4
        ) ON CONFLICT(organization_id,user_id,id) DO UPDATE SET name=EXCLUDED.name,data=EXCLUDED.data,
          revision=growth_templates.revision+1 WHERE growth_templates.kind=EXCLUDED.kind AND growth_templates.revision=$7
        RETURNING id,kind,name,data,revision`, [...scoped(scope),id,kind,name,data,version])
      if (row) return row
      const [existing] = await tx.query(`SELECT id,kind,name,data,revision,(name=$5 AND data=$6::text::jsonb) AS identical
        FROM growth_templates WHERE organization_id=$1 AND user_id=$2 AND id=$3 AND kind=$4`, [...scoped(scope),id,kind,name,data])
      if (!existing) throw new InputError('Modelo não encontrado.',404)
      const { identical, ...stored } = existing
      if (identical) return stored
      throw new InputError('O modelo mudou em outra sessão. Reabra a versão atual.',409)
    })
    res.json(saved)
  }))
  router.get('/growth/opportunities/:id', endpoint(async (req,res) => {
    const scope = await growthAccess(db, req.user)
    const row = await growthOpportunity(db,scope,uuid(req.params.id))
    const events = await db.query(`
      SELECT id,kind,data,at FROM growth_events WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3
      ORDER BY at DESC,id DESC LIMIT 150`, [...scoped(scope),row.id])
    const leads = await db.query(`
      SELECT l.id,l.data->>'name' AS name,l.data->>'source' AS source
      FROM lead_search_results l JOIN lead_searches s ON (s.organization_id,s.id)=(l.organization_id,l.search_id)
      LEFT JOIN crm_lead_candidates c ON c.organization_id=l.organization_id
        AND ((c.source='Busca Lead' AND c.source_key=l.identity_key)
          OR (c.source='OpenStreetMap' AND l.data->>'source'='OpenStreetMap' AND c.source_key=l.data->>'sourceKey'))
      WHERE l.organization_id=$1 AND COALESCE(l.client_id,c.client_id)=$2
      ORDER BY (l.id=$3::uuid) DESC NULLS LAST,s.created_at DESC,l.id LIMIT 100`, [scope.org,row.client_id,row.lead_id ?? null])
    const proposals = await db.query(`
      SELECT p.id,p.title,CASE WHEN v.revoked_at IS NOT NULL THEN 'revoked'
        WHEN v.status='published' AND v.expires_at <= now() THEN 'expired'
        ELSE COALESCE(v.status,'draft') END AS status FROM quote_proposals p
      LEFT JOIN LATERAL (SELECT status,expires_at,revoked_at FROM commercial_proposal_versions v
        WHERE (v.organization_id,v.user_id,v.proposal_id)=(p.organization_id,p.user_id,p.id)
        ORDER BY (v.status='accepted') DESC,v.number DESC LIMIT 1) v ON true
      WHERE p.organization_id=$1 AND p.user_id=$2 AND p.opportunity_id=$3
        AND to_jsonb(p)->>'deleted_at' IS NULL AND to_jsonb(p)->>'archived_at' IS NULL
      ORDER BY p.created_at DESC LIMIT 50`, [...scoped(scope),row.id])
    const { lead, ...visible } = row
    const { features } = scope
    res.json({ ...visible, sequence:features[sequences]?.allowed?visible.sequence:null, events:events.filter(event =>
      (features[magnets]?.allowed || event.data.document !== 'magnet') &&
      (features[sequences]?.allowed || !sequenceActions.includes(event.kind))), leads, proposals,
      diagnosis: diagnose(row.client_name ?? row.title,row.commercial_service || row.profile?.service || '',lead ?? null) })
  }))
  router.get('/growth/opportunities/:id/quote-context', endpoint(async (req,res) => {
    const scope = await growthAccess(db, req.user)
    if (!scope.features['commercial.calculator']?.allowed) throw new InputError('Calculadora indisponível para esta conta.',403)
    const row = await growthOpportunity(db,scope,uuid(req.params.id))
    res.json({ client_id:row.client_id,client_name:row.client_name,service:row.commercial_service || row.profile?.service,
      observation:row.lead?.evidence?.[0]?.fact ?? row.description,source_url:row.lead?.sourceUrl })
  }))
  router.post('/growth/opportunities/:id/events', endpoint(async (req,res) => {
    await growthAccess(db,req.user)
    const id = uuid(req.params.id), operation = uuid(req.body?.id)
    const kind = required(req.body?.kind, ['configure','set_priority','generate','save',...interactions,...sequenceActions,...planActions])
    const input = payload(req.body?.data ?? {})
    const feature = sequenceActions.includes(kind) ? sequences : input.document === 'magnet' && ['generate','save'].includes(kind) ? magnets : base
    const event = await db.transaction(async tx => {
      const scope = await growthAccess(tx,req.user,feature)
      const params = [...scoped(scope),id]
      await tx.query('SELECT id FROM users WHERE organization_id=$1 AND id=$2 FOR UPDATE', scoped(scope))
      const row = await growthOpportunity(tx,scope,id,true)
      // Serialize decisions from all opportunities of the same client.
      await tx.query('SELECT id FROM clients WHERE organization_id=$1 AND id=$2 FOR UPDATE',[scope.org,row.client_id])
      const [recentContact] = await tx.query("SELECT kind FROM growth_events WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3 AND kind IN ('reply','meeting','refused') ORDER BY at DESC,id DESC LIMIT 1",params)
      const [blocked] = await tx.query('SELECT 1 FROM growth_contact_blocks WHERE organization_id=$1 AND client_id=$2',[scope.org,row.client_id])
      const fingerprint = hash(JSON.stringify([id,kind,input]))
      const [previous] = await tx.query('SELECT kind,data,at,fingerprint FROM growth_events WHERE organization_id=$1 AND user_id=$2 AND id=$3',
        [...scoped(scope),operation])
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new InputError('Operação já usada com outros dados.',409)
        return { id:operation,kind,data:previous.data,at:previous.at }
      }
      if ((blocked || ['lost','won'].includes(row.stage)) && ['sent','enroll','resume','reschedule','plan_schedule'].includes(kind)) {
        throw new InputError('O contato está bloqueado ou a oportunidade está encerrada.',409)
      }
      if (recentContact?.kind === 'refused' && ['sent','enroll','resume','reschedule','plan_schedule'].includes(kind)) throw new InputError('Registre a retomada pelo cliente antes de voltar a abordá-lo.',409)
      if (row.sequence && kind === 'sent' && ['waiting','active'].includes(row.sequence.status)) {
        await growthAccess(tx,req.user,sequences)
      }
      let sequence: Sequence | null = row.sequence ?? null
      const at = new Date().toISOString()
      let data: Record<string, unknown> = {}
      await tx.query(`INSERT INTO growth_opportunities(organization_id,user_id,opportunity_id)
        VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, params)
      if (kind === 'configure') {
        const playbook = input.playbookId ? await template(tx,scope,'playbook',input.playbookId) : null
        const profileId = playbook?.data?.profileId ?? input.profileId
        const profile = profileId ? await template(tx,scope,'profile',profileId) : null
        const leadId = input.leadId ? uuid(input.leadId) : null
        if (leadId) {
          const [lead] = await tx.query(`SELECT 1 FROM lead_search_results l
            LEFT JOIN crm_lead_candidates c ON c.organization_id=l.organization_id
            AND ((c.source='Busca Lead' AND c.source_key=l.identity_key)
              OR (c.source='OpenStreetMap' AND l.data->>'source'='OpenStreetMap' AND c.source_key=l.data->>'sourceKey'))
            WHERE l.organization_id=$1 AND l.id=$2 AND COALESCE(l.client_id,c.client_id)=$3`, [scope.org,leadId,row.client_id])
          if (!lead) throw new InputError('Vincule um resultado importado para o cliente desta oportunidade.',404)
        }
        data = { profileId:profile?.id ?? null,leadId,strategy:playbook?.name ?? null }
        await tx.query('UPDATE growth_opportunities SET profile_id=$4,lead_id=$5,strategy=$6 WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3',
          [...params,data.profileId,leadId,data.strategy])
      } else if (kind === 'set_priority') {
        const priorityValue = input.priority === null ? null : required(input.priority,['high','medium','low'])
        const note = input.note === undefined ? row.commercial_note : text(input.note,1600,true)
        const service = input.service === undefined ? row.commercial_service : text(input.service,240,true)
        data = { priority:priorityValue, note, service }
        await tx.query(`UPDATE growth_opportunities SET manual_priority=$4,commercial_note=$5,commercial_service=$6
          WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3`, [...params,priorityValue,note,service])
      } else if (planActions.includes(kind)) {
        if (sequence?.status === 'active' && !scope.features[sequences]?.allowed) {
          throw new InputError('Cadências indisponíveis para esta conta.',403)
        }
        const dueAt = kind === 'plan_schedule' ? futureDate(input.dueAt,at) : null
        const planState = kind === 'plan_complete' ? 'complete' : kind === 'plan_dismiss' ? 'dismissed' : null
        await tx.query(`UPDATE growth_opportunities SET plan_state=$4,plan_updated_at=clock_timestamp()
          WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3`, [...params,planState])
        await setReminder(tx,scope,row,dueAt)
        if (sequence?.status === 'active') {
          sequence = { ...sequence, dueAt, status:dueAt ? 'active' : 'paused' }
          await tx.query(`UPDATE growth_opportunities SET sequence=$4::text::jsonb
            WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3`, [...params,JSON.stringify(sequence)])
        }
        data = { dueAt, status:planState }
      } else if (kind === 'enroll') {
        if (sequence && !['complete','cancelled'].includes(sequence.status)) throw new InputError('Cancele a sequência atual antes de iniciar outra.',409)
        const selected = input.templateId ? (await template(tx,scope,'sequence',input.templateId)).data : initialCadence
        const [last] = await tx.query(`SELECT kind,at FROM growth_events WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3
          AND kind IN ('sent','reply','refused','no_contact','meeting') ORDER BY at DESC,id DESC LIMIT 1`,params)
        if (last?.kind === 'refused') throw new InputError('Registre uma resposta ou reunião após a retomada pelo cliente antes de iniciar outra cadência.',409)
        sequence = { ...selected, status:'waiting', step:0, startedAt:null, dueAt:null }
        if (!row.sequence && last?.kind === 'sent') sequence = advanceSequence(sequence!,'sent',new Date(last.at).toISOString())
        data = { templateId:input.templateId || null }
        await recordSaasUsage(tx,scope.org,feature,operation,fingerprint,scope.limit)
      } else if (kind === 'generate' || kind === 'save') {
        const document = required(input.document,documentKinds)
        if (kind === 'save') {
          const parent = uuid(input.parent)
          const [version] = await tx.query("SELECT data->>'document' AS document FROM growth_events WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3 AND id=$4 AND kind IN ('generate','save')",
            [...params,parent])
          if (version?.document !== document) throw new InputError('Versão não encontrada.',404)
          data = { document,parent,body:text(input.body,16000) }
        } else {
          const profile = input.profileId ? (await template(tx,scope,'profile',input.profileId)).data : row.profile
          const service = text(input.service || row.commercial_service || profile?.service,240)
          const lead = row.lead as Opportunity | null
          const name = row.client_name ?? row.title
          if (document === 'approach') {
            if (blocked || recentContact?.kind==='refused' || ['lost','won'].includes(row.stage)) throw new InputError('O contato está bloqueado ou a oportunidade foi encerrada.',409)
            const purpose = required(input.purpose ?? (input.followUp===true ? 'follow_up' : 'first'),approachPurposes)
            const channel = input.channel === undefined ? null : required(input.channel,approachChannels) as typeof approachChannels[number]
            const [contact] = ['follow_up','resume'].includes(purpose) ? await tx.query(`SELECT kind FROM growth_events
              WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3 AND kind IN ('sent','meeting','reply')
              ORDER BY at DESC,id DESC LIMIT 1`,params) : []
            const [proposal] = purpose === 'proposal' ? await tx.query(`SELECT title FROM quote_proposals p
              WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3 AND ($4::uuid IS NULL OR id=$4)
              AND to_jsonb(p)->>'deleted_at' IS NULL AND to_jsonb(p)->>'archived_at' IS NULL
              ORDER BY created_at DESC,id DESC LIMIT 1`,[...params,input.proposalId ? uuid(input.proposalId) : null]) : []
            const result = draftApproach(name,service,lead,required(input.tone,tones),{
              purpose, contact:contact?.kind ?? null, proposal:proposal?.title ?? null,
              objection:purpose === 'objection' ? text(input.objection ?? '',240,true) : '',
            })
            const body = channel === 'email' ? 'Assunto: '+result.subject+'\n\n'+result.email : channel ? result[channel] :
              Object.entries(result).map(([key,value]) => labels[key]+'\n'+value).join('\n\n')
            data = { document,purpose,channel,body }
          } else if (document === 'magnet') {
            data = { document,body:leadMagnet(text(input.model,80),input.audience==='profile' && profile ? profile.niche : input.audience==='service' ? service : name,service,input.audience==='lead' ? lead : null) }
          } else {
            const objection = input.objectionId ? await template(tx,scope,'objection',input.objectionId) : null
            data = { document,body:salesPreparation(service,objection?.name ?? text(input.objection ?? '',240,true),
              objection?.data?.response ?? 'Pergunte o que está por trás da objeção e combine o próximo passo com o cliente.') }
          }
          await recordSaasUsage(tx,scope.org,feature,operation,fingerprint,scope.limit)
        }
      } else {
        if (sequenceActions.includes(kind) && !sequence) throw new InputError('Vincule uma sequência primeiro.',409)
        const dueAt = input.dueAt ? futureDate(input.dueAt,at) : undefined
        data = { note:text(input.note ?? '',1600,true),dueAt:dueAt ?? null }
        if (kind === 'sent') data.channel = required(input.channel,['email','whatsapp','instagram','other'])
        if (sequence) sequence = advanceSequence(sequence,kind,at,dueAt)
        if (kind === 'no_contact') {
          await tx.query('INSERT INTO growth_contact_blocks(organization_id,client_id,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
            [scope.org,row.client_id,scope.user])
          await tx.query(`UPDATE reminders r SET completed=true FROM opportunities o
            WHERE (o.organization_id,o.id)=(r.organization_id,r.linked_id) AND o.organization_id=$1 AND o.client_id=$2 AND r.linked_type='growth'`,
            [scope.org,row.client_id])
          await tx.query(`UPDATE growth_opportunities g SET sequence=g.sequence||'{"status":"cancelled","dueAt":null}'::jsonb
            FROM opportunities o WHERE (o.organization_id,o.id)=(g.organization_id,g.opportunity_id)
            AND o.organization_id=$1 AND o.client_id=$2 AND g.sequence->>'status' IN ('waiting','active','paused','review')`,[scope.org,row.client_id])
        }
        if (['reply','meeting'].includes(kind) && ['qualification','proposal'].includes(row.stage)) {
          await tx.query("UPDATE opportunities SET stage='negotiation',updated_at=now() WHERE organization_id=$1 AND id=$2",[scope.org,id])
        } else if (interactions.includes(kind)) {
          await tx.query('UPDATE opportunities SET updated_at=now() WHERE organization_id=$1 AND id=$2',[scope.org,id])
        }
        if (dueAt && (!sequence || ['complete','cancelled'].includes(sequence.status)) && ['meeting','no_reply'].includes(kind) && !blocked && (recentContact?.kind!=='refused'||kind==='meeting') && !['won','lost'].includes(row.stage)) {
          await setReminder(tx,scope,row,dueAt)
        } else if (['sent','reply','refused','no_contact'].includes(kind) && (!sequence || ['complete','cancelled'].includes(sequence.status))) {
          await setReminder(tx,scope,row,null)
        }
      }
      if (sequence && (sequenceActions.includes(kind) || interactions.includes(kind)) && (sequence !== row.sequence || ['sent','reply','refused','no_contact'].includes(kind))) {
        await tx.query('UPDATE growth_opportunities SET sequence=$4::text::jsonb WHERE organization_id=$1 AND user_id=$2 AND opportunity_id=$3',
          [...params,JSON.stringify(sequence)])
        await setReminder(tx,scope,row,blocked || ['won','lost'].includes(row.stage) ? null : sequence.dueAt)
      }
      const [saved] = await tx.query(`INSERT INTO growth_events(organization_id,user_id,opportunity_id,id,kind,data,fingerprint)
        VALUES($1,$2,$3,$4,$5,$6::text::jsonb,$7) RETURNING id,kind,data,at`, [...params,operation,kind,JSON.stringify(data),fingerprint])
      return saved
    })
    res.json(event)
  }))
}

const labels: Record<string,string> = {subject:'Assunto',whatsapp:'WhatsApp',email:'E-mail',instagram:'Instagram',
  introduction:'Apresentação',invitation:'Convite',questions:'Qualificação'}
