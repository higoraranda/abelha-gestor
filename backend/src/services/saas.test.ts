import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import type { Database } from './platform-db'

test('SaaS isolates platform authority, resolves temporal grants and rolls back usage', async () => {
  const { resolveSaasAccess, recordSaasUsage } = require('./saas') as typeof import('./saas')
  const pg = new PGlite()
  const adapt = (db: Pick<PGlite, 'query' | 'transaction'>): Database => ({
    query: async (sql, params) => (await db.query(sql, params)).rows as never,
    transaction: fn => db.transaction(tx => fn(adapt(tx as unknown as PGlite))),
  })
  const db = adapt(pg)
  try {
    for (const name of [
      'schema.sql', 'migrations/20261105_personal_crm.sql', 'migrations/20261111_personal_platform.sql',
      'migrations/20261125_account_invites.sql', 'migrations/20261127_managed_accounts.sql', 'migrations/20261130_saas_foundation.sql',
    ]) {
      if (name.includes('account_invites')) await pg.exec("WITH o AS (INSERT INTO organizations(name) VALUES('Legacy') RETURNING id) INSERT INTO users(organization_id,email) SELECT id,'legacy@example.invalid' FROM o")
      await pg.exec(readFileSync('src/db/' + name, 'utf8'))
    }
    async function account(name: string, role = 'owner') {
      const [org] = await db.query('INSERT INTO organizations(name) VALUES($1) RETURNING id', [name])
      const [user] = await db.query("INSERT INTO users(email,organization_id,account_role,password_hash) VALUES($1,$2,$3,'synthetic') RETURNING id", [name+'@example.invalid', org.id, role])
      return { organizationId: String(org.id), userId: String(user.id), role }
    }
    const primary = await account('platform'), tenant = await account('tenant'), guest = await account('guest', 'member')
    const proposal = 'commercial.proposals', legacy = new Set([tenant.organizationId, guest.organizationId])
    await db.query('INSERT INTO saas_platform_owner(user_id,organization_id) VALUES($1,$2)', [primary.userId, primary.organizationId])
    await assert.rejects(db.query('DELETE FROM saas_platform_owner'),{code:'23514'})
    await assert.rejects(db.query('UPDATE users SET account_role=$2 WHERE id=$1',[primary.userId,'member']),{code:'23514'})
    assert.equal((await resolveSaasAccess(db, primary)).platformAdmin, true)
    assert.equal((await resolveSaasAccess(db, {...primary, organizationId:tenant.organizationId})).platformAdmin, false)
    assert.equal((await resolveSaasAccess(db, tenant)).features[proposal].allowed, false)
    assert.equal((await resolveSaasAccess(db, guest, legacy)).features[proposal].allowed, false)
    assert.equal((await resolveSaasAccess(db, tenant, legacy)).features[proposal].source, 'legacy')
    await db.query("INSERT INTO saas_organization_plans VALUES($1,'free','manual')", [tenant.organizationId])
    assert.equal((await resolveSaasAccess(db, tenant, legacy)).features[proposal].allowed, false)
    await db.query("INSERT INTO saas_entitlement_overrides VALUES($1,$2,'grant',now()+interval '1 day',1)", [tenant.organizationId, proposal])
    const access = (await resolveSaasAccess(db, tenant)).features[proposal]
    assert.deepEqual(access, {allowed:true,source:'manual',limit:1,available:true})
    await db.query("UPDATE saas_feature_flags SET mode='selective' WHERE feature_key=$1", [proposal])
    assert.equal((await resolveSaasAccess(db,tenant)).features[proposal].allowed,false)
    await db.query('INSERT INTO saas_selective_flags VALUES($1,$2,true)', [tenant.organizationId,proposal])
    assert.equal((await resolveSaasAccess(db,tenant)).features[proposal].allowed,true)
    const reserve = (key: string, fingerprint = key) => db.transaction(tx => recordSaasUsage(tx, tenant.organizationId, proposal, key, fingerprint, 1))
    await assert.rejects(db.transaction(async tx => {
      await recordSaasUsage(tx, tenant.organizationId, proposal, 'failed', 'failed', 1)
      throw new Error('operation failed')
    }), /operation failed/)
    assert.equal(await reserve('one'),true)
    assert.equal(await reserve('one'),false)
    await assert.rejects(reserve('one','changed'), {status:409})
    await assert.rejects(reserve('two'), {status:429})
    const competing = await Promise.allSettled([reserve('second', 'second'),reserve('third','third')])
    assert.ok(competing.every(result => result.status === 'rejected' && result.reason.status === 429))
    await db.query("UPDATE saas_usage_counters SET period_start=period_start-interval '1 month'")
    assert.equal(await reserve('one'),false)
    assert.equal(await reserve('new-month'),true)
    await db.query("UPDATE saas_entitlement_overrides SET expires_at=now() WHERE organization_id=$1",[tenant.organizationId])
    assert.equal((await resolveSaasAccess(db,tenant)).features[proposal].allowed,false)
    await db.query('UPDATE organizations SET platform_suspended_at=now() WHERE id=$1', [tenant.organizationId])
    assert.equal((await resolveSaasAccess(db,tenant)).features['crm.basic'].allowed,false)
  } finally { await pg.close() }
})
