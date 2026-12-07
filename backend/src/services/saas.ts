import { InputError } from './personal'
import type { Database } from './platform-db'

export type SaasIdentity = { organizationId: string; userId: string; role: string }
export type FeatureAccess = { allowed: boolean; source: string; limit: number | null; available: boolean }
export type SaasAccess = {
  platformAdmin: boolean
  betaTester: boolean
  plan: { code: string; name: string; source: string; billingExempt: boolean }
  features: Record<string, FeatureAccess>
}

type AccessRow = {
  account_active: boolean; platform_owner: boolean; account_role: string; plan_code: string
  plan_name: string; plan_source: string | null; key: string; premium: boolean
  implemented: boolean; operational: boolean; plan_grant: boolean; plan_limit: number | null
  rollout_mode: string | null
  explicit_decision: 'grant' | 'deny' | null; explicit_limit: number | null
  member_projects: boolean
  beta_tester: boolean
  individual: boolean
}

export async function isPlatformOwner(db: Database, actor: Pick<SaasIdentity, 'organizationId'|'userId'>) {
  const [owner] = await db.query(
    `SELECT 1 FROM saas_platform_owner p
      JOIN users u ON (u.organization_id,u.id)=(p.organization_id,p.user_id)
      JOIN organizations o ON o.id=p.organization_id
      WHERE p.organization_id=$1 AND p.user_id=$2 AND u.account_role='owner'
        AND u.platform_suspended_at IS NULL AND u.account_disabled_at IS NULL AND o.platform_suspended_at IS NULL`,
    [actor.organizationId,actor.userId])
  return Boolean(owner)
}

export const retiredSaasFeatureKeys = ['commercial.prompt_generation', 'integrations.evolution', 'integrations.delivery']

const betaFeatures = new Set([
  'beta.dashboard','crm.basic','commercial.calculator','commercial.proposals','commercial.contracts',
  'commercial.project_conversion','projects.basic','tasks.basic','beta.agenda','beta.finance',
  'beta.personal_finance','beta.subscriptions',
])
const betaOptional = new Set(['beta.pipeline'])
export const betaEntitlementManaged = (key:string) => betaFeatures.has(key) || betaOptional.has(key)

export async function resolveSaasAccess(db: Database, actor: SaasIdentity, legacyIds: ReadonlySet<string> = new Set()): Promise<SaasAccess> {
  const rows = await db.query<AccessRow>(`
    SELECT f.key,f.premium,f.implemented,ff.mode AS rollout_mode,
      (u.id IS NOT NULL AND u.account_role=$3 AND u.platform_suspended_at IS NULL
        AND to_jsonb(u)->>'account_disabled_at' IS NULL AND o.platform_suspended_at IS NULL) AS account_active,
      (p.user_id IS NOT NULL) AS platform_owner, u.account_role,
      COALESCE((to_jsonb(u)->>'member_projects_enabled')::boolean,true) AS member_projects,
      COALESCE((to_jsonb(u)->>'beta_tester')::boolean,false) AS beta_tester,
      NOT EXISTS (SELECT 1 FROM users peer WHERE peer.organization_id=o.id AND peer.id<>u.id) AS individual,
      plan.code AS plan_code,plan.name AS plan_name,op.source AS plan_source,
      (pf.feature_key IS NOT NULL) AS plan_grant,pf.limit_quantity AS plan_limit,
      e.decision AS explicit_decision,e.limit_quantity AS explicit_limit,
      ((ff.mode IS NULL OR ff.mode='enabled' OR (ff.mode='selective' AND sf.enabled IS TRUE))
        AND sf.enabled IS DISTINCT FROM false) AS operational
    FROM organizations o
    JOIN saas_plans plan ON plan.code=COALESCE((SELECT plan_code FROM saas_organization_plans WHERE organization_id=o.id),'free')
    CROSS JOIN saas_features f
    LEFT JOIN users u ON u.organization_id=o.id AND u.id=$2
    LEFT JOIN saas_platform_owner p ON (p.organization_id,p.user_id)=(o.id,u.id)
    LEFT JOIN saas_organization_plans op ON op.organization_id=o.id
    LEFT JOIN saas_plan_features pf ON pf.plan_code=plan.code AND pf.feature_key=f.key
    LEFT JOIN saas_entitlement_overrides e ON e.organization_id=o.id AND e.feature_key=f.key
      AND (e.expires_at IS NULL OR e.expires_at>statement_timestamp())
    LEFT JOIN saas_feature_flags ff ON ff.feature_key=f.key
    LEFT JOIN saas_selective_flags sf ON sf.organization_id=o.id AND sf.feature_key=f.key
    WHERE o.id=$1 AND NOT(f.key=ANY($4::text[]))`, [actor.organizationId,actor.userId,actor.role,retiredSaasFeatureKeys])
  const first = rows[0]
  const platformAdmin = Boolean(first?.account_active && first.platform_owner && first.account_role === 'owner')
  const betaTester = Boolean(first?.beta_tester && first.account_role === 'member')
  const legacy = !first?.plan_source && legacyIds.has(actor.organizationId.toLowerCase())
  const features: Record<string, FeatureAccess> = {}
  for (const row of rows) {
    const rolloutAllowed = !row.key.startsWith('growth.') || row.rollout_mode !== 'selective' || platformAdmin
    const available = row.account_active && row.implemented && row.operational && rolloutAllowed
    const decision = (allowed: boolean, source: string, limit: number | null = null) => ({ allowed,source,limit,available })
    if (!available) features[row.key] = decision(false, row.account_active ? 'unavailable' : 'account')
    else if (betaTester) {
      if (!row.individual) features[row.key] = decision(false,'account')
      else if (!betaEntitlementManaged(row.key)) features[row.key] = decision(false,'role')
      else if (row.explicit_decision === 'deny') features[row.key] = decision(false,'revoked')
      else if (row.explicit_decision === 'grant') features[row.key] = decision(true,'manual',row.explicit_limit)
      else features[row.key] = decision(betaFeatures.has(row.key),'beta')
    }
    else if (row.premium && row.account_role !== 'owner') features[row.key] = decision(false,'role')
    else if (row.account_role !== 'owner' && ['crm.basic','tasks.basic'].includes(row.key)) features[row.key] = decision(false,'role')
    else if (row.account_role === 'member' && row.key === 'projects.basic' && !row.member_projects) features[row.key] = decision(false,'role')
    else if (!row.premium && !row.key.startsWith('integrations.')) features[row.key] = decision(true,'plan')
    else if (row.explicit_decision === 'deny') features[row.key] = decision(false,'revoked')
    else if (row.explicit_decision === 'grant') features[row.key] = decision(true,'manual',row.explicit_limit ?? row.plan_limit)
    else if (platformAdmin && row.premium) features[row.key] = decision(true,'platform_owner',row.plan_limit)
    else if (row.plan_grant) features[row.key] = decision(true,'plan',row.plan_limit)
    else if (legacy && row.key.startsWith('commercial.')) features[row.key] = decision(true,'legacy')
    else features[row.key] = decision(false,'plan')
  }
  return {
    platformAdmin, betaTester,
    plan: { code: first?.plan_code ?? 'free',name: first?.plan_name ?? 'Free',source: first?.plan_source ?? (legacy ? 'legacy' : 'default'),billingExempt:platformAdmin || betaTester },
    features,
  }
}

// Call inside the same transaction as the business write, using a server-derived
// operation key. Uniqueness spans periods so later retries cannot consume twice.
export async function recordSaasUsage(db: Database, organizationId: string, feature: string, key: string, fingerprint: string, limit: number | null) {
  const [operation] = await db.query(`
    INSERT INTO saas_usage_operations(organization_id,feature_key,operation_key,fingerprint,period_start)
    VALUES($1,$2,$3,$4,date_trunc('month',now() AT TIME ZONE 'UTC')::date)
    ON CONFLICT DO NOTHING RETURNING period_start::text`, [organizationId,feature,key,fingerprint])
  if (!operation) {
    const [existing] = await db.query('SELECT fingerprint FROM saas_usage_operations WHERE organization_id=$1 AND feature_key=$2 AND operation_key=$3',
      [organizationId,feature,key])
    if (existing?.fingerprint !== fingerprint) throw new InputError('A operação já foi usada com outros dados.',409)
    return false
  }
  const [counter] = await db.query(`
    INSERT INTO saas_usage_counters(organization_id,feature_key,period_start,quantity)
    SELECT $1,$2,$3,1 WHERE $4::int IS NULL OR $4>0
    ON CONFLICT (organization_id,feature_key,period_start)
    DO UPDATE SET quantity=saas_usage_counters.quantity+1
    WHERE $4 IS NULL OR saas_usage_counters.quantity<$4
    RETURNING quantity`, [organizationId,feature,operation.period_start,limit])
  if (!counter) throw new InputError('O limite mensal desta funcionalidade foi atingido.',429)
  return true
}
