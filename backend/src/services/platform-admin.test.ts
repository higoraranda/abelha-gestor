import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import bcrypt from 'bcryptjs'
import express from 'express'
import postgres from 'postgres'
import { postgresDatabase } from './platform-db'

test('administration verifies the platform identity, confirms writes and audits scoped access changes', async () => {
  const pg = new PGlite()
  let server: ReturnType<express.Express['listen']> | undefined
  let socket: PGLiteSocketServer | undefined
  let sql: ReturnType<typeof postgres> | undefined
  const password = 'synthetic administrative password'
  const load = (path: string) => pg.exec(readFileSync('src/db/' + path, 'utf8'))
  try {
    await load('schema.sql')
    await load('migrations/20261111_personal_platform.sql')
    const { rows: [primary] } = await pg.query<{id: string}>("INSERT INTO organizations(name) VALUES('Ateliê inicial') RETURNING id")
    const { rows: [owner] } = await pg.query<{id: string}>("INSERT INTO users(organization_id,email,password_hash) VALUES($1,'platform@example.invalid',$2) RETURNING id", [primary.id, await bcrypt.hash(password, 4)])
    await load('migrations/20261125_account_invites.sql')
    await load('migrations/20261125_password_reset.sql')
    await load('migrations/20261127_managed_accounts.sql')
    await load('migrations/20261130_saas_foundation.sql')
    socket = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 })
    await socket.start()
    sql = postgres('postgresql://postgres:postgres@' + socket.getServerConn() + '/postgres', { ssl: false, max: 1 })
    const db = postgresDatabase(sql)
    await db.query('INSERT INTO saas_platform_owner(user_id,organization_id) VALUES($1,$2)', [owner.id, primary.id])
    const [external] = await db.query("INSERT INTO organizations(name) VALUES('Ateliê externo') RETURNING id")
    const [other] = await db.query("INSERT INTO users(organization_id,email,account_role) VALUES($1,'owner@example.invalid','owner') RETURNING id", [external.id])
    const [member] = await db.query("INSERT INTO users(organization_id,email) VALUES($1,'member@example.invalid') RETURNING id", [external.id])
    await db.query("INSERT INTO clients(organization_id,name) VALUES($1,'Cliente sintético privado')", [external.id])

    const { createPlatformAdminRouter } = require('../routes/platform-admin') as typeof import('../routes/platform-admin')
    const app = express()
    app.use(express.json())
    const authenticate: express.RequestHandler = (req, _res, next) => {
      const identity = req.get('X-Synthetic-Identity')
      if (identity === 'platform') req.user = { userId: owner.id, organizationId: primary.id, role: 'owner' }
      if (identity === 'owner') req.user = { userId: other.id, organizationId: external.id, role: 'owner' }
      if (identity === 'member') req.user = { userId: member.id, organizationId: external.id, role: 'member' }
      next()
    }
    app.use('/admin', createPlatformAdminRouter(db, authenticate))
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const base = 'http://127.0.0.1:' + address.port + '/admin'
    async function request(path: string, body?: object, identity = 'platform', originGuard = true) {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Synthetic-Identity': identity,
          ...(originGuard ? { 'X-Abelha-Client': 'web' } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      return { status: response.status, data: await response.json() as any, headers: response.headers }
    }

    assert.equal((await request('/overview', undefined, '')).status, 401)
    assert.equal((await request('/overview', undefined, 'owner')).status, 403)
    assert.equal((await request('/overview', undefined, 'member')).status, 403)
    const overview = await request('/overview')
    assert.equal(overview.status, 200)
    assert.equal(overview.data.users.total, 3)
    assert.equal(overview.data.organizations.total, 2)
    assert.match(overview.headers.get('cache-control') ?? '', /no-store/)
    const organizations = await request('/organizations?q=externo&pageSize=1')
    assert.equal(organizations.data.total, 1)
    assert.equal(organizations.data.items[0].id, external.id)
    const accounts = await request('/users?organizationId=' + external.id)
    assert.equal(accounts.data.total, 2)
    assert.doesNotMatch(JSON.stringify(accounts.data), /password_hash|account_access_version|Cliente sintético privado/)

    const planPath = '/organizations/' + external.id + '/plan'
    const confirming = { confirmed: true, reason: 'Homologação da concessão', currentPassword: password }
    const assignment = { ...confirming, planCode: 'pro' }
    assert.equal((await request(planPath, assignment, 'owner')).status, 403)
    assert.equal((await request(planPath, assignment, 'platform', false)).status, 403)
    assert.equal((await request(planPath, { ...assignment, confirmed: false })).status, 400)
    assert.equal((await request(planPath, { ...assignment, currentPassword: 'incorrect' })).status, 403)
    assert.equal((await request(planPath, { ...assignment, organizationId: primary.id })).status, 400)
    const assigned = await request(planPath, assignment)
    assert.equal(assigned.status, 200)
    assert.match(assigned.headers.get('x-request-id') ?? '', /^[a-f0-9-]{36}$/)
    const featurePath = '/organizations/' + external.id + '/features/commercial.proposals'
    assert.equal((await request(featurePath, { ...confirming, decision: 'allow', limit: 4, expiresAt: null })).status, 200)
    let detail = await request('/organizations/' + external.id)
    assert.equal(detail.status, 200)
    assert.equal(detail.data.organization.planCode, 'pro')
    assert.equal(detail.data.entitlements.find((feature: {key: string}) => feature.key === 'commercial.proposals').decision, 'allow')
    assert.doesNotMatch(JSON.stringify(detail.data), /Cliente sintético privado|currentPassword|synthetic administrative password/)
    assert.equal((await request(featurePath, { ...confirming, decision: 'deny', limit: null, expiresAt: null })).status, 200)
    detail = await request('/organizations/' + external.id)
    assert.equal(detail.data.entitlements.find((feature: {key: string}) => feature.key === 'commercial.proposals').allowed, false)
    assert.equal((await request(featurePath, { ...confirming, decision: 'inherit', limit: null, expiresAt: null })).status, 200)

    const suspend = { ...confirming, active: false }
    assert.equal((await request('/users/' + owner.id + '/status', suspend)).status, 409)
    assert.equal((await request('/organizations/' + primary.id + '/status', suspend)).status, 409)
    assert.equal((await request('/users/' + member.id + '/status', suspend)).status, 200)
    assert.equal((await request('/users?state=suspended')).data.total, 1)
    assert.equal((await request('/users/' + member.id + '/status', { ...suspend, active: true })).status, 200)
    assert.equal((await request('/organizations/' + external.id + '/status', suspend)).status, 200)
    assert.equal((await request('/organizations?state=suspended')).data.total, 1)
    const audit = await request('/audit?organizationId=' + external.id)
    assert.equal(audit.status, 200)
    assert.equal(audit.data.total, 7)
    assert.ok(audit.data.items.every((event: any) => event.actorUserId === owner.id && event.organizationId === external.id && event.reason === confirming.reason))
    assert.ok(audit.data.items.some((event: any) => event.correlationId === assigned.headers.get('x-request-id')))
    assert.doesNotMatch(JSON.stringify(audit.data), /password|account_access_version|Cliente sintético privado/)

    assert.equal((await request('/organizations/' + external.id + '/status', { ...suspend, active: true })).status, 200)
    assert.equal((await request('/overview')).data.organizations.premium, 2)
    const plans = await request('/plans')
    const pro = plans.data.find((plan: { code: string }) => plan.code === 'pro')
    const proposalKey = 'commercial.proposals'
    const limited = pro.features.map((feature: { key: string; limit: number | null }) => feature.key === proposalKey ? { ...feature, limit: 4 } : feature)
    assert.equal((await request('/plans/pro', { ...confirming, description: pro.description, features: limited })).status, 200)
    assert.equal((await request('/plans/free', { ...confirming, description: pro.description, features: [] })).status, 400)
    const usage = await request('/usage?organizationId=' + external.id)
    assert.equal(usage.status, 200)
    assert.deepEqual(usage.data.find((feature: { key: string }) => feature.key === proposalKey), {
      key: proposalKey, periodStart: new Date().toISOString().slice(0, 7) + '-01', used: 0, limit: 4, remaining: 4,
    })

    const globalFlag = '/features/' + proposalKey
    const orgFlag = '/organizations/' + external.id + '/flags/' + proposalKey
    const targetAccess = async () => (await request('/organizations/' + external.id)).data.entitlements.find((feature: { key: string }) => feature.key === proposalKey)
    assert.equal((await request(globalFlag, { ...confirming, enabled: false, mode: 'global' })).status, 200)
    assert.equal((await request(orgFlag, { ...confirming, enabled: true })).status, 200)
    assert.equal((await targetAccess()).allowed, false)
    assert.equal((await request(globalFlag, { ...confirming, enabled: true, mode: 'selective' })).status, 200)
    assert.equal((await targetAccess()).allowed, true)
    assert.equal((await request(orgFlag, { ...confirming, enabled: null })).status, 200)
    assert.equal((await targetAccess()).allowed, false)
    assert.equal((await request('/features/crm.basic', { ...confirming, enabled: false, mode: 'global' })).status, 400)
    await assert.rejects(db.query('UPDATE saas_audit SET reason=$1 WHERE id=$2', ['Teste sintético', audit.data.items[0].id]), /append-only/)
  } finally {
    if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()))
    if (sql) await sql.end({ timeout: 2 })
    if (socket) await socket.stop()
    await pg.close()
  }
})
