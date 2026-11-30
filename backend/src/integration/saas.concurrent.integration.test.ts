import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import postgres from 'postgres'
import { postgresDatabase } from '../services/platform-db'
import { recordSaasUsage } from '../services/saas'

const location = process.env.ABELHA_SAAS_TEST_DATABASE
test('concurrent SaaS quota writes wait for the committed counter on distinct PostgreSQL sessions', {skip:!location,timeout:20_000}, async () => {
  const address = new URL(location!)
  assert.equal(address.protocol,'postgresql:')
  assert.equal(address.hostname,'127.0.0.1')
  assert.equal(address.pathname,'/abelha_saas_concurrent')
  assert.ok(address.port && address.port !== '5432')
  const connection = () => postgres(location!,{max:1,ssl:false,onnotice:()=>{}})
  const [first,second,observer] = [connection(),connection(),connection()]
  let markReady!: () => void
  let failSetup!: (error: unknown) => void
  let release!: () => void
  const ready = new Promise<void>((resolve,reject) => { markReady=resolve; failSetup=reject })
  const holdReservation = new Promise<void>(resolve => { release=resolve })
  const writes: Promise<unknown>[] = []
  try {
    const [empty] = await observer`SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname='public'`
    assert.equal(empty.tables,0,'The database must be disposable and empty')
    const schema = readFileSync('src/db/schema.sql','utf8').split('CREATE TABLE organizations')[1]
    await observer.unsafe('CREATE TABLE organizations'+schema)
    for (const name of ['20261105_personal_crm.sql','20261111_personal_platform.sql']) {
      await observer.unsafe(readFileSync('src/db/migrations/'+name,'utf8'))
    }
    const [org] = await observer`INSERT INTO organizations(name) VALUES('Fixture de concorrência') RETURNING id`
    await observer`INSERT INTO users(organization_id,email) VALUES(${org.id},'fixture@example.invalid')`
    for (const name of ['20261125_account_invites.sql','20261127_managed_accounts.sql','20261130_saas_foundation.sql']) {
      await observer.unsafe(readFileSync('src/db/migrations/'+name,'utf8'))
    }
    const [sessionA] = await first`SELECT pg_backend_pid() AS pid`
    const [sessionB] = await second`SELECT pg_backend_pid() AS pid`
    assert.notEqual(sessionA.pid,sessionB.pid)
    const feature = 'commercial.proposals'
    const writeA = postgresDatabase(first).transaction(async tx => {
      assert.equal(await recordSaasUsage(tx,org.id,feature,'one','one',1),true)
      markReady()
      await holdReservation
    })
    writes.push(writeA.catch(failSetup))
    await ready
    const writeB = assert.rejects(
      postgresDatabase(second).transaction(tx => recordSaasUsage(tx,org.id,feature,'two','two',1)),
      {status:429},
    )
    writes.push(writeB)
    void writeB.catch(() => {})
    let blocked = false
    for (let attempt=0; attempt<60 && !blocked; attempt++) {
      const [lock] = await observer`SELECT ${sessionA.pid}::int=ANY(pg_blocking_pids(${sessionB.pid}::int)) AS blocked`
      blocked = lock.blocked
      if (!blocked) await setTimeout(25)
    }
    assert.equal(blocked,true,'A second backend is waiting on the open reservation')
    release()
    await Promise.all([writeA,writeB])
    const retry = () => postgresDatabase(second).transaction(tx => recordSaasUsage(tx,org.id,feature,'one','one',1))
    assert.equal(await retry(),false)
    const [usage] = await observer`SELECT quantity::int AS quantity FROM saas_usage_counters WHERE organization_id=${org.id}`
    const [operations] = await observer`SELECT count(*)::int AS aggregate FROM saas_usage_operations WHERE organization_id=${org.id}`
    assert.equal(usage.quantity,1)
    assert.equal(operations.aggregate,1)
  } finally {
    release()
    await Promise.allSettled(writes)
    await Promise.all([first.end({timeout:2}),second.end({timeout:2}),observer.end({timeout:2})])
  }
})
