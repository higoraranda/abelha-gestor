import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { Router, type Request, type RequestHandler, type Response } from 'express'
import { db } from '../db'
import { authMiddleware } from '../middleware/auth'
import { mutationGuard } from '../middleware/mutation-guard'
import { bounded, object } from '../services/commercial'
import { commercialSettings } from '../services/commercial-store'
import { createCredentialBudget } from '../services/credential-budget'
import { InputError, uuid } from '../services/personal'
import { postgresDatabase, type Database } from '../services/platform-db'
import { betaEntitlementManaged, isPlatformOwner, resolveSaasAccess } from '../services/saas'
import { configuredSharedBudget } from '../services/shared-credential-budget'

type Actor = NonNullable<Request['user']>
type Row = Record<string, any>
type Change = { organizationId?: string; target: string; before: Row | null; after: Row | null }

const activityDays = 30
const meteredFeatures = new Set(['commercial.proposals', 'commercial.prompt_generation'])
const organizationActive = 'o.platform_suspended_at IS NULL'
const userActive = `u.platform_suspended_at IS NULL AND ${organizationActive} AND u.account_disabled_at IS NULL`
const planCode = `COALESCE(a.plan_code,'free')`
const organizationColumns = `o.id,o.name,o.created_at AS "createdAt",(${organizationActive}) AS active,
  ${planCode} AS "planCode",p.user_id IS NOT NULL AS "platformOwnerOrganization",
  CASE WHEN a.source IS NOT NULL THEN a.source
    WHEN o.id = ANY($1::uuid[]) THEN 'legacy' ELSE 'default' END AS "planSource",
  occurrences."userCount",occurrences."lastActivityAt"`
const organizationRows = `FROM organizations o
  LEFT JOIN saas_organization_plans a ON a.organization_id=o.id
  LEFT JOIN saas_platform_owner p ON p.organization_id=o.id
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS "userCount",max(COALESCE(platform_last_sign_in_at,member_last_sign_in_at)) AS "lastActivityAt"
    FROM users WHERE organization_id=o.id
  ) occurrences ON true`
const auditColumns = `id,actor_user_id AS "actorUserId",organization_id AS "organizationId",action,target,
  before_state AS before,after_state AS after,reason,correlation_id AS "correlationId",created_at AS "createdAt"`
const featureColumns = `f.key,f.label,f.description,f.premium,f.implemented,
  f.implemented AND COALESCE(ff.mode,'enabled') <> 'disabled' AS enabled,
  CASE WHEN ff.mode='selective' THEN 'selective' ELSE 'global' END AS mode`
const periodStart = "date_trunc('month',now() AT TIME ZONE 'UTC')::date"

function endpoint(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res) => {
    void handler(req, res).catch((error: unknown) => {
      if (error instanceof InputError) return res.status(error.status).json({ error: error.message })
      return res.status(503).json({ error: 'Não foi possível concluir a operação administrativa.' })
    })
  }
}

function row(values: Row[], context: string): Row {
  if (!values.length) throw new InputError(context + ' não encontrado.', 404)
  return values[0]
}

function key(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9_.-]{0,79}$/.test(value)) {
    throw new InputError('Identificador de plano ou funcionalidade inválido.')
  }
  return value
}

function quantity(value: unknown, featureKey: string) {
  if (value === null) return null
  if (!meteredFeatures.has(featureKey)) throw new InputError('Esta funcionalidade ainda não possui medição de consumo.')
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 1_000_000_000) {
    throw new InputError('Informe um limite inteiro de zero a um bilhão ou use sem limite.')
  }
  return value
}

function expiry(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value)) {
    throw new InputError('Informe o vencimento em data e horário UTC.')
  }
  const time = new Date(value)
  if (!Number.isFinite(time.getTime()) || time.getTime() <= Date.now() || time.toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new InputError('Informe um vencimento válido no futuro.')
  }
  return time.toISOString()
}

function pageValue(value: unknown, fallback: number, max: number) {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value) || Number(value) < 1 || Number(value) > max) {
    throw new InputError('Paginação inválida.')
  }
  return Number(value)
}

function filters(req: Request) {
  const page = pageValue(req.query.page, 1, 100000)
  const pageSize = pageValue(req.query.pageSize, 20, 100)
  const state = req.query.state ?? null
  if (state !== null && state !== 'active' && state !== 'suspended') throw new InputError('Estado de conta inválido.')
  const term = req.query.q === undefined ? '' : bounded(req.query.q, 120, 'Busca', false)
  return { page, pageSize, offset: (page - 1) * pageSize, term, active: state === null ? null : state === 'active' }
}

async function pageRows(database: Database, columns: string, from: string, order: string, params: unknown[], page: ReturnType<typeof filters>) {
  const [count] = await database.query('SELECT count(*)::int AS total ' + from, params)
  const items = await database.query(`SELECT ${columns} ${from} ORDER BY ${order} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page.pageSize, page.offset])
  return { items, total: count.total, page: page.page, pageSize: page.pageSize }
}

async function requireOrganization(database: Database, id: string) {
  return row(await database.query('SELECT id,platform_suspended_at IS NULL AS active FROM organizations WHERE id=$1 FOR UPDATE', [id]), 'Organização')
}

async function requireFeature(database: Database, id: string) {
  return row(await database.query('SELECT key,implemented,premium FROM saas_features WHERE key=$1', [id]), 'Recurso')
}

async function plans(database: Database, selected: string | null = null, lock = false) {
  const rows = await database.query(`SELECT p.code,p.name,p.description FROM saas_plans p
    WHERE ($1::text IS NULL OR p.code=$1) ORDER BY p.code${lock ? ' FOR UPDATE' : ''}`, [selected])
  const features = await database.query(`SELECT plan_code AS "planCode",feature_key AS key,limit_quantity AS "limit"
    FROM saas_plan_features WHERE ($1::text IS NULL OR plan_code=$1) ORDER BY feature_key`, [selected])
  return rows.map(plan => ({ ...plan, features: features.filter(feature => feature.planCode === plan.code)
    .map(({ key, limit }) => ({ key, limit: limit === null ? null : Number(limit) })) }))
}

async function getOrganizationAccess(database: Database, organizationId: string, legacyIds: ReadonlySet<string>) {
  const [owner] = await database.query(`SELECT u.id AS "userId",u.organization_id AS "organizationId",u.account_role AS role
    FROM users u LEFT JOIN saas_platform_owner p ON p.user_id=u.id
    WHERE u.organization_id=$1 AND ((u.account_role='owner' AND u.platform_suspended_at IS NULL) OR to_jsonb(u)->>'beta_tester'='true')
    ORDER BY (p.user_id IS NOT NULL) DESC,u.created_at,u.id LIMIT 1`, [organizationId])
  return owner ? resolveSaasAccess(database, owner as Actor, legacyIds) : null
}

type OrganizationAccess = Awaited<ReturnType<typeof getOrganizationAccess>>

async function usage(database: Database, organizationId: string, access: OrganizationAccess) {
  const [current] = await database.query(`SELECT (${periodStart})::text AS "periodStart"`)
  const rows = await database.query(`SELECT feature_key AS key,period_start::text AS "periodStart",quantity
    FROM saas_usage_counters WHERE organization_id=$1 AND period_start >= ${periodStart}-interval '5 months'
    ORDER BY period_start DESC,feature_key`, [organizationId])
  const entries = rows.map(entry => ({ key: String(entry.key), periodStart: String(entry.periodStart), used: Number(entry.quantity) }))
  const counted = new Set(entries.filter(entry => entry.periodStart === current.periodStart).map(entry => entry.key))
  for (const [feature, rule] of Object.entries(access?.features ?? {})) {
    if (rule.allowed && rule.limit !== null && !counted.has(feature)) entries.push({ key: feature, periodStart: current.periodStart, used: 0 })
  }
  return entries.map(entry => {
    const limit = entry.periodStart === current.periodStart ? access?.features[entry.key]?.limit ?? null : null
    return { ...entry, limit, remaining: limit === null ? null : Math.max(0, limit - entry.used) }
  })
}

async function summary(database: Database, legacyIds: string[]) {
  const [users] = await database.query(`SELECT count(*)::int AS total,
    count(*) FILTER (WHERE (${userActive}) AND COALESCE(u.platform_last_sign_in_at,u.member_last_sign_in_at)>=now()-($1::int*interval '1 day'))::int AS active
    FROM users u JOIN organizations o ON o.id=u.organization_id`, [activityDays])
  const [organizations] = await database.query(`WITH orgs AS (
    SELECT o.id,(${organizationActive}) AS active,${planCode} AS plan,a.plan_code IS NULL AS unassigned,p.user_id IS NOT NULL AS platform
    FROM organizations o LEFT JOIN saas_organization_plans a ON a.organization_id=o.id
      LEFT JOIN saas_platform_owner p ON p.organization_id=o.id
  ), premium AS (
    SELECT x.id FROM orgs x WHERE x.active
      AND EXISTS (SELECT 1 FROM users u WHERE u.organization_id=x.id AND u.account_role='owner'
        AND u.platform_suspended_at IS NULL AND u.account_disabled_at IS NULL)
      AND EXISTS (
        SELECT 1 FROM saas_features f
        LEFT JOIN saas_feature_flags flag ON flag.feature_key=f.key
        LEFT JOIN saas_selective_flags selective ON selective.organization_id=x.id AND selective.feature_key=f.key
        LEFT JOIN saas_entitlement_overrides e ON e.organization_id=x.id AND e.feature_key=f.key AND (e.expires_at IS NULL OR e.expires_at>now())
        LEFT JOIN saas_plan_features pf ON pf.plan_code=x.plan AND pf.feature_key=f.key
        WHERE f.premium AND f.implemented AND COALESCE(flag.mode,'enabled')<>'disabled'
          AND selective.enabled IS DISTINCT FROM false AND (flag.mode IS DISTINCT FROM 'selective' OR selective.enabled IS TRUE)
          AND CASE WHEN e.decision IS NOT NULL THEN e.decision='grant' WHEN x.platform THEN true
              WHEN pf.feature_key IS NOT NULL THEN true ELSE x.unassigned AND x.id=ANY($1::uuid[]) AND f.key LIKE 'commercial.%' END
      )
  ) SELECT count(*)::int AS total,count(*) FILTER (WHERE active)::int AS active,
      (SELECT count(*)::int FROM premium) AS premium FROM orgs`, [legacyIds])
  const breakdown = await database.query(`WITH assigned AS (
    SELECT ${planCode} AS code FROM organizations o LEFT JOIN saas_organization_plans a ON a.organization_id=o.id
  ) SELECT p.code,p.name,count(assigned.code)::int AS count FROM saas_plans p LEFT JOIN assigned ON assigned.code=p.code
    GROUP BY p.code,p.name ORDER BY p.code`)
  const [grants] = await database.query(`SELECT count(*)::int AS active FROM saas_entitlement_overrides
    WHERE decision='grant' AND (expires_at IS NULL OR expires_at>now())`)
  const [features] = await database.query(`SELECT count(*) FILTER(WHERE f.implemented)::int AS total,
    count(*) FILTER(WHERE f.implemented AND COALESCE(ff.mode,'enabled')<>'disabled')::int AS enabled
    FROM saas_features f LEFT JOIN saas_feature_flags ff ON ff.feature_key=f.key`)
  const [consumption] = await database.query(`SELECT (${periodStart})::text AS "periodStart",COALESCE(sum(quantity),0)::text AS operations
    FROM saas_usage_counters WHERE period_start=${periodStart}`)
  const [evolution] = await database.query('SELECT count(DISTINCT organization_id)::int AS configured FROM evolution_instances')
  const integrationFlags = await database.query<{feature_key: string; mode: string}>("SELECT feature_key,mode FROM saas_feature_flags WHERE feature_key IN ('integrations.evolution','integrations.delivery')")
  const integrationState = (feature: string, configured: boolean) => configured && integrationFlags.find(entry => entry.feature_key === feature)?.mode !== 'disabled'
    ? 'configured' : 'unavailable'
  return {
    users: { ...users, activityWindowDays: activityDays }, organizations, plans: breakdown, grants, features,
    usage: { ...consumption, operations: Number(consumption.operations) },
    integrations: [
      { key: 'evolution', label: 'WhatsApp', state: integrationState('integrations.evolution', evolution.configured > 0), configuredOrganizations: evolution.configured },
      { key: 'delivery', label: 'Entregas', state: integrationState('integrations.delivery', Boolean(process.env.ABELHA_INTEGRATION_TOKEN || process.env.GITHUB_WEBHOOK_SECRET)) },
    ],
  }
}

export function createPlatformAdminRouter(database: Database = postgresDatabase(db), authenticate: RequestHandler = authMiddleware) {
  const router = Router()
  const budget = createCredentialBudget()
  const legacyIds = commercialSettings().organizationIds
  const legacy = [...legacyIds]
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next() }, authenticate, mutationGuard,
    (req, res, next) => {
      const actor = req.user
      if (!actor) return res.status(401).json({ error: 'Entre na sua conta.' })
      void isPlatformOwner(database, actor).then(allowed => {
        if (!allowed) return res.status(403).json({ error: 'Acesso exclusivo do administrador da plataforma.' })
        next()
      }).catch(() => { res.status(503).json({ error: 'Não foi possível verificar o acesso administrativo.' }) })
    })

  function mutate(fields: readonly string[], action: string, perform: (tx: Database, req: Request, body: Row) => Promise<Change>) {
    return endpoint(async (req, res) => {
      const input = object(req.body, [...fields, 'confirmed', 'reason', 'currentPassword'])
      if (input.confirmed !== true) throw new InputError('Confirme a operação administrativa.')
      const reason = bounded(input.reason, 500, 'Motivo')
      const password = input.currentPassword
      if (typeof password !== 'string' || !password || password.length > 1024 || reason === password || (password.length >= 8 && reason.includes(password))) {
        throw new InputError('Informe a senha atual somente no campo de senha.')
      }
      const actor = req.user!
      const attempt = 'platform-admin:' + actor.userId
      const shared = configuredSharedBudget(database, 'login')
      if (!budget.reserve(attempt) || (shared && !await shared.reserve(attempt))) {
        throw new InputError('Aguarde antes de tentar confirmar outra operação.', 429)
      }
      const correlationId = randomUUID()
      const payload = Object.fromEntries(fields.map(field => [field, input[field]]))
      const change = await database.transaction(async tx => {
        const [account] = await tx.query('SELECT password_hash FROM users WHERE id=$1 AND organization_id=$2 FOR UPDATE', [actor.userId, actor.organizationId])
        if (!account || !await isPlatformOwner(tx, actor) || !account.password_hash || !await bcrypt.compare(password, account.password_hash)) {
          throw new InputError('Não foi possível confirmar a senha atual.', 403)
        }
        budget.success(attempt)
        if (shared) await configuredSharedBudget(tx, 'login')!.success(attempt)
        const result = await perform(tx, req, payload)
        await tx.query(`INSERT INTO saas_audit(actor_user_id,organization_id,action,target,before_state,after_state,reason,correlation_id)
          VALUES($1,$2,$3,$4,$5::text::jsonb,$6::text::jsonb,$7,$8)`, [actor.userId, result.organizationId ?? null, action, result.target,
          result.before === null ? null : JSON.stringify(result.before), result.after === null ? null : JSON.stringify(result.after), reason, correlationId])
        return result
      })
      res.set('X-Request-Id', correlationId).json({ changed: true, state: change.after, correlationId })
    })
  }

  router.get('/overview', endpoint(async (_req, res) => res.json(await summary(database, legacy))))
  router.get('/organizations', endpoint(async (req, res) => {
    const page = filters(req)
    const plan = req.query.plan === undefined ? null : key(req.query.plan)
    // The first parameter is referenced by the projection; the predicate keeps the count query type-compatible.
    const from = `${organizationRows} WHERE $1::uuid[] IS NOT NULL
      AND ($2::text='' OR strpos(lower(o.name),lower($2))>0 OR o.id::text=$2)
      AND ($3::bool IS NULL OR (${organizationActive})=$3) AND ($4::text IS NULL OR ${planCode}=$4)`
    res.json(await pageRows(database, organizationColumns, from, 'o.created_at DESC NULLS LAST,o.id', [legacy, page.term, page.active, plan], page))
  }))

  router.get('/users', endpoint(async (req, res) => {
    const page = filters(req)
    const organizationId = req.query.organizationId === undefined ? null : uuid(req.query.organizationId)
    const from = `FROM users u JOIN organizations o ON o.id=u.organization_id
      LEFT JOIN saas_organization_plans a ON a.organization_id=o.id LEFT JOIN saas_platform_owner p ON p.organization_id=o.id
      WHERE ($1::text='' OR strpos(lower(COALESCE(u.name,'')),lower($1))>0 OR strpos(lower(u.email),lower($1))>0 OR u.id::text=$1)
      AND ($2::bool IS NULL OR (${userActive})=$2) AND ($3::uuid IS NULL OR u.organization_id=$3)`
    const columns = `u.id,u.name,u.email,u.account_role AS role,COALESCE((to_jsonb(u)->>'beta_tester')::boolean,false) AS "betaTester",(${userActive}) AS active,
      u.platform_suspended_at IS NULL AS "platformActive",(${organizationActive}) AS "organizationActive",
      u.created_at AS "createdAt",COALESCE(u.platform_last_sign_in_at,u.member_last_sign_in_at) AS "lastActivityAt",u.organization_id AS "organizationId",
      o.name AS "organizationName",${planCode} AS "planCode",COALESCE(p.user_id=u.id,false) AS "platformOwner"`
    res.json(await pageRows(database, columns, from, 'u.created_at DESC NULLS LAST,u.id', [page.term, page.active, organizationId], page))
  }))

  router.get('/plans', endpoint(async (_req, res) => res.json(await plans(database))))
  router.get('/features', endpoint(async (_req, res) => {
    const features = await database.query(`SELECT ${featureColumns}
      FROM saas_features f LEFT JOIN saas_feature_flags ff ON ff.feature_key=f.key ORDER BY f.key`)
    res.json(features.map(feature => ({ ...feature, metered: meteredFeatures.has(feature.key) })))
  }))

  router.get('/audit', endpoint(async (req, res) => {
    const page = filters(req)
    const organizationId = req.query.organizationId === undefined ? null : uuid(req.query.organizationId)
    const userId = req.query.userId === undefined ? null : uuid(req.query.userId)
    const from = `FROM saas_audit WHERE ($1::uuid IS NULL OR organization_id=$1)
      AND ($2::text='' OR strpos(action,$2)>0 OR strpos(target,$2)>0)
      AND ($3::text IS NULL OR (action='user.status' AND target=$3))`
    res.json(await pageRows(database, auditColumns, from, 'created_at DESC,id DESC', [organizationId, page.term, userId], page))
  }))

  router.get('/usage', endpoint(async (req, res) => {
    const organizationId = uuid(req.query.organizationId)
    row(await database.query('SELECT id FROM organizations WHERE id=$1', [organizationId]), 'Organização')
    res.json(await usage(database, organizationId, await getOrganizationAccess(database, organizationId, legacyIds)))
  }))

  router.get('/organizations/:id', endpoint(async (req, res) => {
    const organizationId = uuid(req.params.id)
    const organization = row(await database.query(`SELECT ${organizationColumns} ${organizationRows} WHERE o.id=$2`, [legacy, organizationId]), 'Organização')
    const access = await getOrganizationAccess(database, organizationId, legacyIds)
    const entitlements = (await database.query(`SELECT f.key,override.decision,override.expires_at AS "expiresAt",override.limit_quantity AS "overrideLimit",
      selective.enabled AS "flagEnabled" FROM saas_features f
      LEFT JOIN saas_entitlement_overrides override ON override.feature_key=f.key AND override.organization_id=$1
      LEFT JOIN saas_selective_flags selective ON selective.feature_key=f.key AND selective.organization_id=$1 ORDER BY f.key`, [organizationId]))
      .map(entry => ({ ...entry, decision: entry.decision === 'grant' ? 'allow' : entry.decision,
        overrideLimit: entry.overrideLimit === null ? null : Number(entry.overrideLimit),
        managed: access?.betaTester === true ? betaEntitlementManaged(entry.key) : undefined,
        allowed: access?.features[entry.key]?.allowed ?? false, source: access?.features[entry.key]?.source ?? 'account',
        limit: access?.features[entry.key]?.limit ?? null }))
    const audit = await database.query(`SELECT ${auditColumns} FROM saas_audit WHERE organization_id=$1 ORDER BY created_at DESC,id DESC LIMIT 10`, [organizationId])
    res.json({ organization: {...organization,betaTester:access?.betaTester===true}, entitlements, usage: await usage(database, organizationId, access), audit })
  }))

  router.patch('/plans/:code', mutate(['description', 'features'], 'plan.updated', async (tx, req, body) => {
    const code = key(req.params.code)
    const description = bounded(body.description, 500, 'Descrição')
    const before = row(await plans(tx, code, true), 'Plano')
    if (!Array.isArray(body.features) || body.features.length > 100) throw new InputError('Informe as funcionalidades do plano.')
    const features = body.features.map((entry: unknown) => {
      const feature = object(entry, ['key', 'limit'])
      const featureKey = key(feature.key)
      return { key: featureKey, limit: quantity(feature.limit, featureKey) }
    })
    const keys = features.map(feature => feature.key)
    if (new Set(keys).size !== keys.length) throw new InputError('Cada funcionalidade deve aparecer uma única vez.')
    const available = await tx.query('SELECT key,premium,implemented FROM saas_features WHERE key=ANY($1::text[])', [keys])
    if (available.length !== keys.length || available.some(feature => !feature.implemented)) {
      throw new InputError('Inclua somente funcionalidades disponíveis no plano.')
    }
    const baseline = await tx.query('SELECT key FROM saas_features WHERE NOT premium AND implemented AND key LIKE $1', ['%.basic'])
    if (baseline.some(feature => !keys.includes(feature.key))) throw new InputError('Preserve as funcionalidades essenciais do plano.')
    await tx.query('UPDATE saas_plans SET description=$2 WHERE code=$1', [code, description])
    await tx.query('DELETE FROM saas_plan_features WHERE plan_code=$1', [code])
    if (features.length) await tx.query(`INSERT INTO saas_plan_features(plan_code,feature_key,limit_quantity)
      SELECT $1,s.feature_key,s.limit_quantity FROM unnest($2::text[],$3::int[]) AS s(feature_key,limit_quantity)`,
    [code, keys, features.map(feature => feature.limit)])
    return { target: code, before, after: row(await plans(tx, code), 'Plano') }
  }))

  router.patch('/organizations/:id/plan', mutate(['planCode'], 'organization.plan', async (tx, req, body) => {
    const organizationId = uuid(req.params.id)
    const code = key(body.planCode)
    await requireOrganization(tx, organizationId)
    row(await tx.query('SELECT code FROM saas_plans WHERE code=$1', [code]), 'Plano')
    const [before] = await tx.query('SELECT plan_code AS "planCode",source FROM saas_organization_plans WHERE organization_id=$1', [organizationId])
    const [after] = await tx.query(`INSERT INTO saas_organization_plans(organization_id,plan_code,source) VALUES($1,$2,'manual')
      ON CONFLICT(organization_id) DO UPDATE SET plan_code=EXCLUDED.plan_code,source=EXCLUDED.source
      RETURNING plan_code AS "planCode",source`, [organizationId, code])
    return { organizationId, target: organizationId, before: before ?? { planCode: 'free', source: legacyIds.has(organizationId) ? 'legacy' : 'default' }, after }
  }))

  router.patch('/organizations/:id/features/:key', mutate(['decision', 'expiresAt', 'limit'], 'organization.entitlement', async (tx, req, body) => {
    const organizationId = uuid(req.params.id)
    const featureKey = key(req.params.key)
    const { decision } = body
    if (!['allow', 'deny', 'inherit'].includes(decision)) throw new InputError('Escolha conceder, bloquear ou herdar do plano.')
    const expiresAt = expiry(body.expiresAt)
    const limit = quantity(body.limit, featureKey)
    if ((decision === 'inherit' && expiresAt !== null) || (decision !== 'allow' && limit !== null)) {
      throw new InputError('Configure validade e limite conforme a concessão.')
    }
    await requireOrganization(tx, organizationId)
    const feature = await requireFeature(tx, featureKey)
    const access = await getOrganizationAccess(tx,organizationId,legacyIds)
    if (!feature.implemented || (access?.betaTester ? !betaEntitlementManaged(featureKey) : !feature.premium)) {
      throw new InputError('Esta funcionalidade não aceita concessões para esta organização.')
    }
    const fields = 'decision,expires_at AS "expiresAt",limit_quantity AS "limit"'
    const [before] = await tx.query(`SELECT ${fields} FROM saas_entitlement_overrides WHERE organization_id=$1 AND feature_key=$2`, [organizationId, featureKey])
    let after = null
    if (decision === 'inherit') {
      await tx.query('DELETE FROM saas_entitlement_overrides WHERE organization_id=$1 AND feature_key=$2', [organizationId, featureKey])
    } else {
      [after] = await tx.query(`INSERT INTO saas_entitlement_overrides(organization_id,feature_key,decision,expires_at,limit_quantity)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(organization_id,feature_key) DO UPDATE SET
          decision=EXCLUDED.decision,expires_at=EXCLUDED.expires_at,limit_quantity=EXCLUDED.limit_quantity RETURNING ${fields}`,
      [organizationId, featureKey, decision === 'allow' ? 'grant' : 'deny', expiresAt, limit])
    }
    return { organizationId, target: featureKey, before: before ?? null, after }
  }))

  router.patch('/features/:key', mutate(['enabled', 'mode'], 'feature.flag', async (tx, req, body) => {
    const featureKey = key(req.params.key)
    if (typeof body.enabled !== 'boolean' || !['global', 'selective'].includes(body.mode)) {
      throw new InputError('Informe o estado operacional e o modo de liberação.')
    }
    const feature = await requireFeature(tx, featureKey)
    if (!feature.implemented || featureKey.endsWith('.basic')) throw new InputError('Esta funcionalidade não permite alterações operacionais.')
    const mode = body.enabled ? (body.mode === 'global' ? 'enabled' : 'selective') : 'disabled'
    const [before] = await tx.query('SELECT mode FROM saas_feature_flags WHERE feature_key=$1', [featureKey])
    const [after] = await tx.query(`INSERT INTO saas_feature_flags(feature_key,mode) VALUES($1,$2)
      ON CONFLICT(feature_key) DO UPDATE SET mode=EXCLUDED.mode RETURNING mode`, [featureKey, mode])
    return { target: featureKey, before: before ?? { mode: 'enabled' }, after }
  }))

  router.patch('/organizations/:id/flags/:key', mutate(['enabled'], 'organization.feature_flag', async (tx, req, body) => {
    const organizationId = uuid(req.params.id)
    const featureKey = key(req.params.key)
    const enabled = body.enabled
    if (typeof enabled !== 'boolean' && enabled !== null) throw new InputError('Informe o estado operacional da organização.')
    await requireOrganization(tx, organizationId)
    const feature = await requireFeature(tx, featureKey)
    if (!feature.implemented || featureKey.endsWith('.basic')) throw new InputError('Esta funcionalidade não permite alterações operacionais.')
    const [before] = await tx.query('SELECT enabled FROM saas_selective_flags WHERE organization_id=$1 AND feature_key=$2', [organizationId, featureKey])
    if (enabled === null) {
      await tx.query('DELETE FROM saas_selective_flags WHERE organization_id=$1 AND feature_key=$2', [organizationId, featureKey])
    } else {
      await tx.query(`INSERT INTO saas_selective_flags(organization_id,feature_key,enabled) VALUES($1,$2,$3)
        ON CONFLICT(organization_id,feature_key) DO UPDATE SET enabled=EXCLUDED.enabled`, [organizationId, featureKey, enabled])
    }
    return { organizationId, target: featureKey, before: before ?? null, after: enabled === null ? null : { enabled } }
  }))

  router.patch('/users/:id/status', mutate(['active'], 'user.status', async (tx, req, body) => {
    const userId = uuid(req.params.id)
    if (typeof body.active !== 'boolean') throw new InputError('Informe o estado da conta.')
    const current = row(await tx.query(`SELECT u.organization_id AS "organizationId",u.platform_suspended_at IS NULL AS active,
      EXISTS(SELECT 1 FROM saas_platform_owner WHERE user_id=u.id) AS "platformOwner" FROM users u WHERE u.id=$1 FOR UPDATE`, [userId]), 'Usuário')
    if (current.platformOwner) throw new InputError('O administrador da plataforma deve permanecer ativo.', 409)
    if (current.active !== body.active) await tx.query(`UPDATE users SET platform_suspended_at=CASE WHEN $2::bool THEN NULL ELSE now() END,
      account_access_version=gen_random_uuid(),account_status_changed_at=now(),password_reset_hash=NULL,password_reset_expires_at=NULL WHERE id=$1`,
    [userId, body.active])
    return { organizationId: current.organizationId, target: userId, before: { active: current.active }, after: { active: body.active } }
  }))

  router.patch('/organizations/:id/status', mutate(['active'], 'organization.status', async (tx, req, body) => {
    const organizationId = uuid(req.params.id)
    if (typeof body.active !== 'boolean') throw new InputError('Informe o estado da organização.')
    const current = await requireOrganization(tx, organizationId)
    if (organizationId === req.user!.organizationId) throw new InputError('A organização do administrador deve permanecer ativa.', 409)
    if (current.active !== body.active) {
      await tx.query('UPDATE organizations SET platform_suspended_at=CASE WHEN $2::bool THEN NULL ELSE now() END WHERE id=$1', [organizationId, body.active])
      await tx.query(`UPDATE users SET account_access_version=gen_random_uuid(),password_reset_hash=NULL,password_reset_expires_at=NULL
        WHERE organization_id=$1`, [organizationId])
    }
    return { organizationId, target: organizationId, before: { active: current.active }, after: { active: body.active } }
  }))

  return router
}
