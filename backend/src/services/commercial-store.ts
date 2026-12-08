import { randomUUID } from 'node:crypto'
import type { Database } from './platform-db'
import { InputError } from './personal'
import { proposalText } from './quote-proposal'
import { parseDraft, projectDescription, publicToken, sha, unavailable, workPlan, type Snapshot } from './commercial'

export type CommercialScope = { org: string; user: string }
type Row = Record<string, any>
export type CommercialSettings = { organizationIds: ReadonlySet<string>; secret: string }

export function commercialSettings(env = process.env): CommercialSettings {
  const ids = (env.ABELHA_COMMERCIAL_ORGANIZATION_IDS || '').split(',').map(value => value.trim().toLowerCase())
  return { organizationIds: new Set(ids.filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))),
    secret: env.ABELHA_COMMERCIAL_LINK_SECRET || '' }
}

export function commercialLinkConfigured(settings: CommercialSettings) {
  return Buffer.byteLength(settings.secret, 'utf8') >= 32
}

export const quoteColumns = 'id, client_id, client_name, title, briefing, model, quantities, quote, terms, commercial, presentation, revision, created_at, updated_at'
const versionColumns = 'id, number, draft_revision, published_at, expires_at, viewed_at, sent_at, decided_at'
const versionStatus = "CASE WHEN status='published' AND revoked_at IS NOT NULL THEN 'revoked' WHEN status='published' AND expires_at<=now() THEN 'expired' ELSE status END AS status"
const linkState = "CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at<=now() THEN 'expired' ELSE 'active' END AS link_state"
const contractColumns = 'id, supplier_name, version, title, clauses, status, published_at, acknowledged_at, formalized_at, project_id, evidence IS NOT NULL AS has_evidence'
const eventColumns = 'type, at, version_id, details'
const taskColumns = 't.id, t.title, t.description, t.status, t.due_date, t.priority, t.position, t.parent_id, t.dependency_id'
const scopeParams = ({ org, user }: CommercialScope) => [org, user]

export async function changeProposalDisposition(db: Database, scope: CommercialScope, id: string, action: 'delete' | 'archive', legacy = false) {
  const params = [...scopeParams(scope), id]
  const [proposal] = await db.query(`SELECT approved_at,status,archived_at,deleted_at
    FROM quote_proposals WHERE organization_id=$1 AND user_id=$2 AND id=$3
    AND (commercial IS NULL)=$4 FOR UPDATE`, [...params,legacy])
  if (!proposal || proposal.deleted_at) throw new InputError('Proposta não encontrada nesta conta.',404)
  const [linked] = await db.query(`
    SELECT EXISTS (
      SELECT 1 FROM commercial_proposal_versions v
      WHERE v.organization_id=$1 AND v.user_id=$2 AND v.proposal_id=$3
      AND (v.status='accepted' OR EXISTS (
        SELECT 1 FROM commercial_contracts c WHERE (c.organization_id,c.user_id,c.proposal_version_id)=(v.organization_id,v.user_id,v.id)
      ))
    ) AS preserved`, params)
  const protectedProposal = proposal.status === 'approved' || Boolean(proposal.approved_at) || linked.preserved
  if (action === 'delete' && (protectedProposal || proposal.archived_at)) {
    throw new InputError('Propostas aceitas ou vinculadas a contratos devem ser preservadas. Use Arquivar.',409)
  }
  if (action === 'archive' && !protectedProposal) throw new InputError('Somente propostas aceitas ou vinculadas a contratos podem ser arquivadas.',409)
  const column = action === 'delete' ? 'deleted_at' : 'archived_at'
  await db.query(`UPDATE quote_proposals SET ${column}=now() WHERE organization_id=$1 AND user_id=$2 AND id=$3 AND ${column} IS NULL`,params)
}

export async function quoteDraft(db: Database, scope: CommercialScope, id: string, lock = false) {
  const [row] = await db.query('SELECT ' + quoteColumns + ", to_jsonb(quote_proposals)->>'opportunity_id' AS opportunity_id, to_jsonb(quote_proposals)->>'archived_at' AS archived_at, status AS stored_status FROM quote_proposals WHERE organization_id=$1 AND user_id=$2 AND id=$3 AND commercial IS NOT NULL AND to_jsonb(quote_proposals)->>'deleted_at' IS NULL" + (lock ? ' FOR UPDATE' : ''), [...scopeParams(scope), id])
  if (!row) throw new InputError('Orçamento não encontrado nesta conta.', 404)
  return row
}

function commercialState(proposal: Row, versions: Row[], contract: Row | undefined) {
  if (contract) return contract.status === 'formalized' ? 'formalized' : 'contract_' + contract.status
  const latest = versions[0]
  if (!latest || latest.draft_revision < proposal.revision) return 'draft'
  return latest.status
}

export async function listCommercialProposals(db: Database, scope: CommercialScope, archived = false, clientId: string | null = null) {
  const drafts = await db.query(`
    WITH drafts AS (
      SELECT id, organization_id, user_id, client_id, client_name, title, quote, revision, created_at, updated_at
      FROM quote_proposals WHERE organization_id=$1 AND user_id=$2 AND commercial IS NOT NULL
        AND to_jsonb(quote_proposals)->>'deleted_at' IS NULL
        AND (to_jsonb(quote_proposals)->>'archived_at' IS NOT NULL)=$3
        AND ($4::uuid IS NULL OR client_id=$4::uuid)
      ORDER BY updated_at DESC, id LIMIT 100
    )
    SELECT d.id, d.client_id, coalesce(contract.accepted_client, d.client_name) AS client_name,
      coalesce(contract.accepted_title, d.title) AS title, coalesce(contract.accepted_quote, d.quote) AS quote,
      d.revision, d.created_at, d.updated_at, to_jsonb(latest) AS latest,
      to_jsonb(contract) - 'accepted_quote' - 'accepted_title' - 'accepted_client' AS contract
    FROM drafts d
    LEFT JOIN LATERAL (
      SELECT ${versionColumns}, ${versionStatus}, ${linkState}
      FROM commercial_proposal_versions v
      WHERE v.organization_id=d.organization_id AND v.user_id=d.user_id AND v.proposal_id=d.id
      ORDER BY v.number DESC LIMIT 1
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT c.id, c.status, c.version, c.formalized_at, c.published_at, c.project_id, c.evidence IS NOT NULL AS has_evidence,
        v.snapshot->>'title' AS accepted_title, v.snapshot->>'client_name' AS accepted_client, v.snapshot->'quote' AS accepted_quote
      FROM commercial_proposal_versions v
      JOIN commercial_contracts c ON c.organization_id=v.organization_id AND c.user_id=v.user_id AND c.proposal_version_id=v.id
      WHERE v.organization_id=d.organization_id AND v.user_id=d.user_id AND v.proposal_id=d.id AND v.status='accepted'
    ) contract ON true
    ORDER BY d.updated_at DESC, d.id
  `, [...scopeParams(scope),archived,clientId])
  return drafts.map(({ latest, contract, ...draft }) => {
    const versions = latest ? [latest] : []
    return { ...draft, status: commercialState(draft, versions, contract), versions, contract, project_id: contract?.project_id ?? null }
  })
}

export async function quoteDetails(db: Database, scope: CommercialScope, proposal: Row) {
  const params = [...scopeParams(scope), proposal.id]
  const versions = await db.query('SELECT ' + versionColumns + ', ' + versionStatus + ', ' + linkState +
    ' FROM commercial_proposal_versions WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3 ORDER BY number DESC', params)
  const [contract] = await db.query('SELECT ' + contractColumns +
    ' FROM commercial_contracts WHERE organization_id=$1 AND user_id=$2 AND proposal_version_id IN (SELECT id FROM commercial_proposal_versions WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3)', params)
  const events = await db.query('SELECT ' + eventColumns +
    ' FROM commercial_events WHERE organization_id=$1 AND user_id=$2 AND version_id IN (SELECT id FROM commercial_proposal_versions WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3) ORDER BY at DESC,id DESC LIMIT 200', params)
  return { ...proposal, status: commercialState(proposal, versions, contract), versions, contract: contract || null, project_id: contract?.project_id ?? null, events }
}

export async function clientName(db: Database, org: string, clientId: string) {
  const [client] = await db.query('SELECT name FROM clients WHERE organization_id=$1 AND id=$2 FOR KEY SHARE', [org, clientId])
  if (!client) throw new InputError('Cliente não encontrado nesta organização.', 404)
  return String(client.name).trim().slice(0, 150) || 'Cliente sem nome'
}

export function draftValues(draft: ReturnType<typeof parseDraft>, clientName: string) {
  const { clientId, title, briefing, model, quantities, quote, terms, commercial, presentation } = draft
  const effectiveQuantities = { ...quantities }
  for (const option of commercial.optionalItems) effectiveQuantities[option] = 0
  const proposal = proposalText({ ...draft, client_name: clientName, quantities: effectiveQuantities })
  return [clientId, clientName, title, briefing, JSON.stringify(model), JSON.stringify(quantities), JSON.stringify(quote),
    terms, JSON.stringify(commercial), JSON.stringify(presentation), proposal]
}

export function fromStoredDraft(row: Row) {
  return { clientId: row.client_id, title: row.title, briefing: row.briefing, model: row.model, quantities: row.quantities,
    terms: row.terms, commercial: row.commercial, presentation: row.presentation }
}

export async function recordEvent(db: Database, scope: CommercialScope, versionId: string, type: string, details: Row = {}) {
  await db.query(`
    WITH event AS (
      INSERT INTO commercial_events(organization_id,user_id,version_id,type,details) VALUES($1,$2,$3,$4,$5::text::jsonb)
      ON CONFLICT(version_id,type) DO NOTHING RETURNING version_id,at
    )
    UPDATE quote_proposals q SET updated_at=event.at FROM commercial_proposal_versions v, event
    WHERE v.organization_id=$1 AND v.user_id=$2 AND v.id=event.version_id
      AND q.organization_id=v.organization_id AND q.user_id=v.user_id AND q.id=v.proposal_id
  `, [...scopeParams(scope), versionId, type, JSON.stringify(details)])
}

export async function quoteVersion(db: Database, scope: CommercialScope, proposalId: string, versionId: string) {
  const [row] = await db.query('SELECT ' + versionColumns + ', ' + versionStatus + ', ' + linkState + ', snapshot, token_hash, revoked_at, status AS decision' +
    " FROM commercial_proposal_versions WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3 AND id=$4" +
    " AND EXISTS (SELECT 1 FROM quote_proposals q WHERE q.organization_id=$1 AND q.user_id=$2 AND q.id=$3 AND to_jsonb(q)->>'deleted_at' IS NULL)",
    [...scopeParams(scope), proposalId, versionId])
  if (!row) throw new InputError('Versão comercial não encontrada.', 404)
  return row
}

export function safeVersion(row: Row) {
  const { token_hash: _token, decision: _decision, revoked_at: _revoked, ...safe } = row
  return safe
}

export async function acceptedVersion(db: Database, scope: CommercialScope, proposalId: string) {
  const [row] = await db.query("SELECT id,snapshot FROM commercial_proposal_versions WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3 AND status='accepted'", [...scopeParams(scope), proposalId])
  return row
}

export async function publish(db: Database, scope: CommercialScope, proposal: Row, validDays: number, secret: string,
  beforeWrite?: () => Promise<void>) {
  if (!proposal.client_id) throw new InputError('Vincule um cliente da carteira antes de publicar.', 409)
  await clientName(db, scope.org, proposal.client_id)
  if (await acceptedVersion(db, scope, proposal.id)) throw new InputError('A proposta aceita já está vinculada ao contrato.', 409)
  const params = [...scopeParams(scope), proposal.id]
  const [previous] = await db.query('SELECT id,number,draft_revision,' + versionStatus +
    ' FROM commercial_proposal_versions WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3 ORDER BY number DESC LIMIT 1', params)
  if (previous?.draft_revision === proposal.revision) {
    if (previous.status !== 'published') throw new InputError('Prepare uma nova versão do orçamento antes de publicar novamente.', 409)
    const row = await quoteVersion(db, scope, proposal.id, previous.id)
    const token = publicToken(secret, row.id)
    if (sha(token) !== row.token_hash) throw new InputError('Atualize o orçamento para gerar um novo link com a configuração atual.', 409)
    return { version: safeVersion(row), token }
  }
  await beforeWrite?.()
  const id = randomUUID()
  const token = publicToken(secret, id)
  const { title, briefing, client_name, quantities, quote, terms, commercial, presentation } = proposal
  const snapshot: Snapshot = { title, briefing, client_name, quantities, quote, terms, commercial: { ...commercial, validDays }, presentation }
  const revoked = await db.query("UPDATE commercial_proposal_versions SET revoked_at=now() WHERE organization_id=$1 AND user_id=$2 AND proposal_id=$3 AND status='published' AND revoked_at IS NULL RETURNING id", params)
  for (const old of revoked) await recordEvent(db, scope, old.id, 'revoked')
  await db.query("INSERT INTO commercial_proposal_versions(id,organization_id,user_id,proposal_id,number,draft_revision,token_hash,snapshot,expires_at) VALUES($4,$1,$2,$3,$5,$6,$7,$8::text::jsonb,now()+$9::int*interval '1 day')",
    [...params, id, (previous?.number ?? 0) + 1, proposal.revision, sha(token), JSON.stringify(snapshot), validDays])
  await db.query("UPDATE quote_proposals SET status='awaiting_approval',refused_at=NULL,updated_at=now() WHERE organization_id=$1 AND user_id=$2 AND id=$3", params)
  await recordEvent(db, scope, id, 'published')
  return { version: safeVersion(await quoteVersion(db, scope, proposal.id, id)), token }
}

export async function publicVersion(db: Database, token: string, settings: CommercialSettings, versionId?: string) {
  const [found] = await db.query('SELECT v.id,v.organization_id,v.user_id,v.proposal_id,u.account_role FROM commercial_proposal_versions v JOIN users u ON (u.organization_id,u.id)=(v.organization_id,v.user_id) WHERE v.token_hash=$1', [sha(token)])
  if (!found || (versionId && found.id !== versionId) || publicToken(settings.secret, found.id) !== token) throw unavailable()
  const scope = { org: found.organization_id, user: found.user_id }
  const [active] = await db.query("SELECT id FROM quote_proposals q WHERE organization_id=$1 AND user_id=$2 AND id=$3 AND commercial IS NOT NULL AND to_jsonb(q)->>'deleted_at' IS NULL FOR UPDATE",[...scopeParams(scope),found.proposal_id])
  if (!active) throw unavailable()
  const row = await quoteVersion(db, scope, found.proposal_id, found.id)
  if (row.link_state !== 'active') throw unavailable()
  return { scope, role: String(found.account_role), proposalId: String(found.proposal_id), version: row }
}

export async function contractForVersion(db: Database, scope: CommercialScope, versionId: string) {
  const [contract] = await db.query('SELECT ' + contractColumns + ' FROM commercial_contracts WHERE organization_id=$1 AND user_id=$2 AND proposal_version_id=$3',
    [...scopeParams(scope), versionId])
  return contract
}

export function publicContract(row: Row | undefined) {
  if (!row || row.status === 'draft') return null
  const { id, supplier_name, title, clauses, status, version, published_at, acknowledged_at } = row
  return { id, supplier_name, title, clauses, status, version, published_at, acknowledged_at }
}

export async function createContractDraft(db: Database, scope: CommercialScope, version: Row) {
  const [organization] = await db.query('SELECT name FROM organizations WHERE id=$1', [scope.org])
  if (!organization) throw new InputError('Organização indisponível.', 409)
  await db.query('INSERT INTO commercial_contracts (organization_id,user_id,proposal_version_id,supplier_name,title) VALUES ($1,$2,$3,$4,$5)',
    [...scopeParams(scope), version.id, organization.name, 'Contrato · ' + version.snapshot.title])
}

export async function createContractedProject(db: Database, scope: CommercialScope, snapshot: Snapshot) {
  const steps = workPlan(snapshot)
  const [{ id }] = await db.query("INSERT INTO personal_projects(organization_id,user_id,name,description,pipeline_stage,next_step,blockers) VALUES($1,$2,$3,$4,'planning',$5,$6) RETURNING id",
    [...scopeParams(scope), snapshot.title, projectDescription(snapshot), steps[0].title, snapshot.commercial.dependencies || ''])
  let prior: string | null = null
  for (const [position, step] of steps.entries()) {
    const [parent]: { id: string }[] = await db.query('INSERT INTO delivery_tasks (organization_id,project_user_id,project_id,title,description,priority,position,dependency_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
      [...scopeParams(scope), id, step.title, step.description, step.priority, position * 10, prior])
    await db.query('INSERT INTO personal_milestones(organization_id,user_id,project_id,title,acceptance,position) VALUES($1,$2,$3,$4,$5,$6)',
      [...scopeParams(scope), id, step.title, step.checklist.join('\n'), position])
    for (const [index, item] of step.checklist.entries()) {
      await db.query('INSERT INTO delivery_tasks(organization_id,project_user_id,project_id,title,description,priority,position,parent_id,dependency_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [...scopeParams(scope), id, item, step.description, step.priority, position * 10 + index + 1, parent.id, prior])
    }
    prior = parent.id
  }
  return id as string
}

const projectJoins = `
  FROM personal_projects p
  JOIN commercial_contracts c ON (c.organization_id,c.user_id,c.project_id)=(p.organization_id,p.user_id,p.id)
  JOIN commercial_proposal_versions v ON (v.organization_id,v.user_id,v.id)=(c.organization_id,c.user_id,c.proposal_version_id)
  JOIN quote_proposals q ON (q.organization_id,q.user_id,q.id)=(v.organization_id,v.user_id,v.proposal_id)
  WHERE p.organization_id=$1 AND p.user_id=$2`
const taskOrder = "CASE t.priority WHEN 'high' THEN 0 WHEN 'low' THEN 2 ELSE 1 END,t.position,t.id"
const taskDependency = `LEFT JOIN delivery_tasks d
  ON (d.organization_id,d.project_user_id,d.project_id,d.id)=(t.organization_id,t.project_user_id,t.project_id,t.dependency_id)`
const taskAvailable = `
  t.status<>'done' AND (d.id IS NULL OR d.status='done')
  AND (t.status<>'in_progress' OR NOT EXISTS (
    SELECT 1 FROM delivery_tasks child
    WHERE (child.organization_id,child.project_user_id,child.project_id,child.parent_id)=(t.organization_id,t.project_user_id,t.project_id,t.id)
      AND child.status<>'done'
  ))`

export async function listContractedProjects(db: Database, scope: CommercialScope, filters: {
  page: number; limit: number; search: string; status: string
}) {
  const [result] = await db.query<{
    items: Row[]
    total: number
    summary: { active: number; total: number; completed_steps: number; total_steps: number; due_soon: number }
  }>(`
    WITH projects AS (
      SELECT p.id,p.name,p.status,c.id AS contract_id,v.proposal_id,p.updated_at,
        v.snapshot->>'client_name' AS client_name
      ${projectJoins}
    ), business_day AS (
      SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today
    ), task_progress AS (
      SELECT t.project_id,
        count(*)::int AS total_steps,
        count(*) FILTER (WHERE t.status='done')::int AS completed_steps,
        bool_or(t.status='in_progress') AS started,
        min(t.due_date) FILTER (WHERE t.status<>'done')::text AS due_date,
        bool_or(t.status<>'done' AND t.due_date BETWEEN today AND today+14) AS due_soon
      FROM delivery_tasks t JOIN projects p ON p.id=t.project_id CROSS JOIN business_day
      WHERE t.organization_id=$1 AND t.project_user_id=$2
      GROUP BY t.project_id
    ), progress AS (
      SELECT p.id,p.name,p.client_name,p.contract_id,p.proposal_id,p.updated_at,
        coalesce(t.total_steps,0) AS total_steps, coalesce(t.completed_steps,0) AS completed_steps,
        t.due_date,t.due_soon,
        CASE WHEN p.status='done' OR (t.total_steps>0 AND t.total_steps=t.completed_steps) THEN 'done'
             WHEN p.status='paused' THEN 'paused'
             WHEN p.status='active' OR t.started OR t.completed_steps>0 THEN 'active'
             ELSE 'planned' END AS status
      FROM projects p LEFT JOIN task_progress t ON t.project_id=p.id
    ), matches AS (
      SELECT * FROM progress
      WHERE ($3::text='' OR strpos(lower(name),lower($3))>0 OR strpos(lower(client_name),lower($3))>0)
        AND ($4::text='' OR status=$4)
    ), picked AS (
      SELECT * FROM matches ORDER BY updated_at DESC,id LIMIT $5 OFFSET $6
    )
    SELECT coalesce((
      SELECT jsonb_agg(to_jsonb(p)-'due_soon'-'updated_at' || jsonb_build_object('next_action',to_jsonb(next_task))
        ORDER BY p.updated_at DESC,p.id)
      FROM picked p
      LEFT JOIN LATERAL (
        SELECT t.id,t.title,t.due_date::text AS due_date
        FROM delivery_tasks t ${taskDependency}
        WHERE t.organization_id=$1 AND t.project_user_id=$2 AND t.project_id=p.id AND ${taskAvailable}
        ORDER BY ${taskOrder} LIMIT 1
      ) next_task ON true
    ),'[]'::jsonb) AS items,
    (SELECT count(*)::int FROM matches) AS total,
    (SELECT jsonb_build_object(
      'total',count(*)::int,
      'active',count(*) FILTER (WHERE status IN ('planned','active'))::int,
      'completed_steps',coalesce(sum(completed_steps),0)::int,
      'total_steps',coalesce(sum(total_steps),0)::int,
      'due_soon',count(*) FILTER (WHERE status<>'done' AND due_soon)::int
    ) FROM progress) AS summary
  `, [...scopeParams(scope), filters.search, filters.status, filters.limit, (filters.page - 1) * filters.limit])
  return result
}

export async function contractedProject(db: Database, scope: CommercialScope, projectId: string, lock = false) {
  const params = [...scopeParams(scope), projectId]
  const [row] = await db.query<{ id: string; name: string; description: string; status: string; contract_id: string; supplier_name: string; proposal_id: string; snapshot: Snapshot; client_id: string | null; formalized_at: string }>(
    'SELECT p.id,p.name,p.description,p.status,c.id AS contract_id,c.supplier_name,v.proposal_id,v.snapshot,q.client_id,c.formalized_at ' +
    projectJoins + ' AND p.id=$3' + (lock ? ' FOR UPDATE OF p' : ''), params)
  if (!row) throw new InputError('Projeto contratado não encontrado nesta conta.', 404)
  const storedTasks = await db.query(`
    SELECT ${taskColumns}, (d.id IS NOT NULL AND d.status<>'done') AS blocked, d.title AS blocker,
      (${taskAvailable}) AS available
    FROM delivery_tasks t ${taskDependency}
    WHERE t.organization_id=$1 AND t.project_user_id=$2 AND t.project_id=$3 ORDER BY ${taskOrder}`, params)
  const tasks = storedTasks.map(({ available: _available, ...task }) => task)
  const next = tasks[storedTasks.findIndex(task => task.available)] ?? null
  return { ...row, tasks, next_action: next }
}
