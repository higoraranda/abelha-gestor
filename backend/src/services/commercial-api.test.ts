import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import express from 'express'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import postgres from 'postgres'
import { createCrmRouter } from '../routes/crm'
import { createQuoteModelsRouter } from '../routes/quote-models'
import { postgresDatabase } from './platform-db'
import type { Database } from './platform-db'

test('commercial snapshots, decisions, contract evidence and contracted work stay versioned and scoped', async () => {
  const pg = new PGlite()
  let server: ReturnType<express.Express['listen']> | undefined
  let socket: PGLiteSocketServer | undefined
  let sql: ReturnType<typeof postgres> | undefined
  try {
    const { createCommercialRouter } = require('../routes/commercial') as {
      createCommercialRouter: (db: Database, auth: express.RequestHandler, settings: unknown) => express.Router
    }
    for (const file of [
      'schema.sql', 'migrations/20261105_personal_crm.sql', 'migrations/20261111_personal_platform.sql',
      'migrations/20261126_quote_proposals.sql', 'migrations/20261127_project_pipeline.sql',
      'migrations/20261127_quote_proposal_decisions.sql', 'migrations/20261128_auth_rate_buckets.sql',
      'migrations/20261125_account_invites.sql', 'migrations/20261127_managed_accounts.sql',
      'migrations/20261129_quote_proposal_workflow.sql', 'migrations/20261130_commercial_flow.sql',
      'migrations/20261130_saas_foundation.sql', 'migrations/20261206_private_beta.sql',
      'migrations/20261130_saas_lead_intelligence.sql', 'migrations/20261201_saas_growth.sql',
    ]) {
      if (file.includes('account_invites')) await pg.exec("WITH o AS (INSERT INTO organizations(name) VALUES('Legacy') RETURNING id) INSERT INTO users(organization_id,email) SELECT id,'legacy@example.invalid' FROM o")
      await pg.exec(readFileSync('src/db/' + file, 'utf8'))
    }
    socket = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 })
    await socket.start()
    sql = postgres('postgresql://postgres:postgres@' + socket.getServerConn() + '/postgres', { ssl: false, max: 1 })
    const db = postgresDatabase(sql)
    const [{ id: org }] = await db.query("INSERT INTO organizations(name) VALUES('Ateliê de teste') RETURNING id")
    const [{ id: user }] = await db.query("INSERT INTO users(organization_id,email,account_role) VALUES($1,'example@example.invalid','owner') RETURNING id", [org])
    const [{ id: other }] = await db.query("INSERT INTO users(organization_id,email,account_role) VALUES($1,'other@example.invalid','owner') RETURNING id", [org])
    const [{ id: external }] = await db.query("INSERT INTO organizations(name) VALUES('Organização externa') RETURNING id")
    const [{ id: client }] = await db.query("INSERT INTO clients(organization_id,name) VALUES($1,'Cliente sintético') RETURNING id", [org])
    const app = express()
    app.use(express.json())
    const authenticate: express.RequestHandler = (req, _res, next) => {
      const identity = req.get('X-Test-Identity')
      if (identity) {
        req.organizationId = identity === 'external' ? external : org
        req.user = {
          organizationId: req.organizationId!,
          userId: identity === 'other' ? other : user,
          role: identity === 'member' ? 'member' : 'owner',
        }
      }
      next()
    }
    const settings = { organizationIds: new Set<string>([org]), secret: 'synthetic-only-secret-with-at-least-32-characters' }
    app.use('/commercial', createCommercialRouter(db, authenticate, settings))
    app.use('/crm', createCrmRouter(sql, [authenticate], settings))
    app.use('/legacy', createQuoteModelsRouter(db, authenticate))
    app.use((_req,res)=>{res.status(404).json({error:'Not found'})})
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected loopback port')
    const port = address.port
    async function request(path: string, method = 'GET', data?: unknown, identity = 'owner') {
      const res = await fetch('http://127.0.0.1:' + port + (path.startsWith('/crm') || path.startsWith('/legacy') ? path : '/commercial' + path), {
        method, headers: { 'Content-Type': 'application/json', 'X-Abelha-Client': 'web', 'X-Test-Identity': identity },
        body: data === undefined ? undefined : JSON.stringify(data),
      })
      return { status: res.status, data: await res.json() as any, cache: res.headers.get('cache-control') }
    }
    const draft = {
      clientId: client, title: 'Site e automação de atendimento', briefing: 'Publicar os serviços e organizar os pedidos.',
      terms: 'Entrada antes da implementação.',
      model: { version: 1, name: 'modelo sintético', baseCents: 350000, monthlyCents: 6000, discountBps: 1000,
        lines: [{ id: 'opcional', label: 'Treinamento extra', unit: 'fixed', period: 'once', priceCents: 60000 }] },
      quantities: { opcional: 1000 },
      commercial: { serviceTypes: ['site', 'automation'], optionalItems: ['opcional'], dependencies: 'Identidade visual', payment: { downPaymentCents: 50000, installments: 3 } },
    }
    assert.deepEqual(await request('/access', 'GET', undefined, 'member').then(r => r.data), { enabled: false })
    assert.equal((await request('/proposals', 'POST', draft, 'external')).status, 403)
    assert.equal((await request('/proposals', 'POST', { ...draft, quote: { oneTimeCents: 1 } })).status, 400)
    const initial = await request('/proposals', 'POST', draft)
    assert.equal(initial.status, 201, JSON.stringify(initial))
    assert.equal(initial.data.quote.oneTimeCents, 315000)
    assert.equal(initial.data.quote.lines[0].amountCents, 60000)
    const path = '/proposals/' + initial.data.id
    assert.equal((await request(path, 'GET', undefined, 'other')).status, 404)
    assert.equal((await request('/legacy' + path + '/approve', 'POST', { confirmed: true })).status, 404)
    const first = await request(path + '/publish', 'POST', { revision: 1, validDays: 15 })
    assert.equal(first.status, 201, JSON.stringify(first))
    assert.match(first.data.token, /^[A-Za-z0-9_-]{43}$/)
    const firstPublic = await request('/public/read', 'POST', { token: first.data.token }, '')
    assert.equal(firstPublic.status, 200, JSON.stringify(firstPublic))
    assert.equal(firstPublic.cache, 'no-store')
    assert.equal(firstPublic.data.version.snapshot.quote.oneTimeCents, 315000)
    assert.equal(firstPublic.data.version.snapshot.client_id, undefined)
    assert.equal((await request(path + '/versions/' + first.data.version.id + '/sent', 'POST', {})).status, 200)
    const edited = await request(path, 'PATCH', { ...draft, revision: 1, title: 'Escopo refinado' })
    assert.equal(edited.status, 200, JSON.stringify(edited))
    assert.equal((await request(path + '/versions/' + first.data.version.id)).data.snapshot.title, draft.title)
    const second = await request(path + '/publish', 'POST', { revision: edited.data.revision, validDays: 30 })
    assert.equal(second.status, 201, JSON.stringify(second))
    assert.equal((await request('/public/read', 'POST', { token: first.data.token }, '')).status, 404)
    const unpublished = await request(path, 'PATCH', { revision: edited.data.revision, title: 'Alteração não publicada', model: { ...draft.model, baseCents: 420000 } })
    assert.equal(unpublished.status, 200)
    assert.equal(unpublished.data.quote.oneTimeCents, 378000)
    const decision = (decision: string) => request('/public/decision', 'POST', { token: second.data.token, versionId: second.data.version.id, decision, confirmed: true, representativeName: 'Pessoa sintética' }, '')
    const [accepted, refused] = await Promise.all([decision('accept'), decision('accept')])
    assert.equal(accepted.status, 200, JSON.stringify(accepted))
    assert.equal(refused.status, 200, JSON.stringify(refused))
    assert.equal((await decision('refuse')).status, 409)
    const draftContract = (await request(path)).data.contract
    assert.equal(draftContract.status, 'draft')
    assert.equal((await request(path)).data.project_id, null)
    assert.equal((await request(path + '/contract/publish', 'POST', { version: draftContract.version, reviewed: false })).status, 400)
    const reviewed = await request(path + '/contract', 'PATCH', { version: draftContract.version, title: 'Instrumento de teste', clauses: 'Cláusulas de teste revisadas para este cenário.' })
    assert.equal(reviewed.status, 200, JSON.stringify(reviewed))
    const published = await request(path + '/contract/publish', 'POST', { version: reviewed.data.version, reviewed: true })
    assert.equal(published.status, 200, JSON.stringify(published))
    assert.equal((await request('/public/read', 'POST', { token: second.data.token }, '')).data.contract.title, 'Instrumento de teste')
    const formalization = { version: published.data.version, confirmed: true, evidenceBase64: Buffer.from('%PDF-1.4\nTeste sintético\n%%EOF').toString('base64'), fileName: 'evidencia-teste.pdf' }
    const formalized = await request(path + '/contract/formalize', 'POST', formalization)
    assert.equal(formalized.status, 200, JSON.stringify(formalized))
    assert.equal((await request(path + '/contract/formalize', 'POST', formalization)).data.project_id, formalized.data.project_id)
    const projectPath = '/projects/' + formalized.data.project_id
    const project = await request(projectPath)
    assert.equal(project.status, 200, JSON.stringify(project))
    assert.ok(project.data.tasks.some((task: any) => task.title.includes('site')))
    assert.ok(project.data.tasks.some((task: any) => task.title.includes('automação')))
    assert.match(project.data.next_action.title, /materiais/i)
    assert.ok(project.data.milestones.length > 0)
    assert.ok(project.data.formalized_at)
    const catalog = (await request('/projects?status=planned&limit=1')).data
    assert.equal(catalog.total, 1)
    assert.equal(catalog.items[0].id, formalized.data.project_id)
    assert.equal(catalog.items[0].total_steps, project.data.tasks.length)
    assert.equal(catalog.items[0].next_action.id, project.data.next_action.id)
    assert.deepEqual((await request('/projects?page=2&limit=1')).data.items, [])
    assert.deepEqual((await request('/projects?search=ausente')).data.items, [])
    for (const actor of ['other','external']) {
      const separate = (await request('/projects','GET',undefined,actor)).data
      assert.deepEqual(separate.items, [])
      assert.equal(separate.summary.total, 0)
    }
    assert.equal((await request(projectPath, 'GET', undefined, 'other')).status, 404)
    const board = await request('/crm/tasks?projectId=' + formalized.data.project_id)
    assert.equal(board.status, 200, JSON.stringify(board))
    assert.equal(board.data.total, project.data.tasks.length)
    assert.ok(board.data.items.every((task: any) => task.client_name === 'Cliente sintético'))
    const isolated = await request('/crm/tasks?projectId=' + formalized.data.project_id, 'GET', undefined, 'other')
    assert.equal(isolated.data.total, 0)
    assert.equal((await request('/crm/tasks/' + project.data.next_action.id, 'PATCH', { status: 'done' })).status, 409)
    assert.equal((await request('/crm/tasks/' + project.data.next_action.id, 'PATCH', { status: 'done' }, 'other')).status, 404)
    const custom = await request('/crm/tasks', 'POST', { project_id: formalized.data.project_id, title: 'Revisar documentação' })
    assert.equal(custom.status, 201, JSON.stringify(custom))
    const taskPath='/crm/tasks/'+custom.data.id
    const editedTask=await request(taskPath,'PATCH',{title:'Revisar documentação final',priority:'high',due_date:'2027-01-15',status:'in_progress'})
    assert.equal(editedTask.status,200,JSON.stringify(editedTask))
    assert.equal(editedTask.data.priority,'high')
    assert.equal((await request(taskPath,'PATCH',{status:'done'})).data.status,'done')
    const persisted=(await request('/crm/tasks?taskId='+custom.data.id)).data.items[0]
    assert.equal(persisted.status,'done')
    assert.equal(persisted.title,'Revisar documentação final')
    assert.equal(String(persisted.due_date).slice(0,10),'2027-01-15')
    assert.equal((await request(taskPath,'PATCH',{status:'reopen'})).data.status,'in_progress')
    assert.equal((await request(projectPath+'/prompts','POST',{scope:'next_task'})).status,404)
    assert.equal((await request(projectPath+'/prompts')).status,404)
    assert.equal((await db.query("SELECT quantity FROM saas_usage_counters WHERE organization_id=$1 AND feature_key='commercial.prompt_generation'",[org])).length,0)
    assert.equal((await request(path)).data.events.filter((e: any) => e.type === 'accepted').length, 1)
    const revoked = await request(path + '/versions/' + second.data.version.id + '/revoke', 'POST', {})
    assert.equal(revoked.data.status, 'accepted')
    assert.equal(revoked.data.link_state, 'revoked')
    assert.equal((await request('/public/read', 'POST', { token: second.data.token }, '')).status, 404)
    assert.equal((await request(path)).data.status, 'formalized')
    assert.equal((await request('/public/read', 'POST', { token: 'A'.repeat(43) }, '')).status, 404)
    const refusedDraft = await request('/proposals', 'POST', draft)
    const refusedPath = '/proposals/' + refusedDraft.data.id
    const refusedVersion = await request(refusedPath + '/publish', 'POST', { revision: 1, validDays: 6 })
    const refusal = {token:refusedVersion.data.token,versionId:refusedVersion.data.version.id,decision:'refuse',confirmed:true,reason:'Fora do planejamento.'}
    await db.query("INSERT INTO saas_organization_plans VALUES($1,'free','manual')",[org])
    assert.equal((await request('/access')).data.enabled,false)
    assert.equal((await request('/proposals','POST',draft)).status,403)
    assert.equal((await request(projectPath)).status,200)
    assert.equal((await request(projectPath+'/prompts','POST',{scope:'project'})).status,403)
    assert.equal((await request('/public/read','POST',{token:refusal.token},'')).data.canDecide,false)
    assert.equal((await request('/public/decision','POST',refusal,'')).status,404)
    await db.query("UPDATE saas_feature_flags SET mode='disabled' WHERE feature_key='commercial.proposals'")
    assert.equal((await request('/public/read','POST',{token:refusal.token},'')).status,404)
    assert.equal((await request(refusedPath)).status,200)
    await db.query("UPDATE saas_feature_flags SET mode='enabled' WHERE feature_key='commercial.proposals'")
    await db.query("UPDATE saas_organization_plans SET plan_code='pro' WHERE organization_id=$1",[org])
    assert.equal((await request('/public/decision', 'POST', { token: refusedVersion.data.token, versionId: refusedVersion.data.version.id, decision: 'refuse', confirmed: true, reason: 'Fora do planejamento.' }, '')).status, 200)
    const refusedProposal = (await request(refusedPath)).data
    assert.equal(refusedProposal.status, 'refused')
    assert.equal(refusedProposal.contract, null)
    assert.equal(refusedProposal.project_id, null)
    const pipeline = await request('/proposals')
    assert.equal(pipeline.status, 200)
    assert.equal(pipeline.data[0].status, 'refused')
    assert.equal(pipeline.data[0].versions[0].status, 'refused')
    assert.equal(pipeline.data[1].status, 'formalized')
    assert.equal(pipeline.data[1].contract.has_evidence, true)
    assert.equal(pipeline.data[1].quote.oneTimeCents, 315000)
    assert.equal(pipeline.data[1].title, 'Escopo refinado')
    assert.equal((await request('/proposals', 'GET', undefined, 'other')).data.length, 0)
    const negotiated = await request(refusedPath, 'PATCH', { ...draft, revision: 1, title: 'Escopo renegociado' })
    assert.equal(negotiated.status, 200, JSON.stringify(negotiated))
    const expired = await request(refusedPath + '/publish', 'POST', { revision: 2, validDays: 7 })
    await db.query("UPDATE commercial_proposal_versions SET published_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE id=$1", [expired.data.version.id])
    assert.equal((await request('/public/read', 'POST', { token: expired.data.token }, '')).status, 404)
    assert.equal((await request(refusedPath)).data.status, 'expired')
    const removableDraft = await request('/proposals','POST',draft)
    const removablePath = '/proposals/'+removableDraft.data.id
    const removable = await request(removablePath+'/publish','POST',{revision:1,validDays:7})
    await db.query("UPDATE saas_organization_plans SET plan_code='free' WHERE organization_id=$1",[org])
    await db.query("INSERT INTO saas_entitlement_overrides VALUES($1,'commercial.proposals','grant',NULL,NULL)",[org])
    assert.equal((await request('/proposals','POST',draft)).status,403)
    assert.equal((await request(removablePath,'PATCH',{revision:1,presentation:{}})).status,200)
    await db.query("DELETE FROM saas_entitlement_overrides WHERE organization_id=$1 AND feature_key='commercial.proposals'",[org])
    assert.equal((await request(removablePath+'/versions/'+removable.data.version.id+'/revoke','POST',{})).status,200)
    assert.equal((await request('/public/read','POST',{token:removable.data.token},'')).status,404)
    await db.query("UPDATE saas_organization_plans SET plan_code='pro' WHERE organization_id=$1",[org])
    assert.equal((await request(refusedPath, 'DELETE', undefined, 'other')).status, 404)
    assert.equal((await request(refusedPath, 'DELETE')).status, 200)
    assert.equal((await request(refusedPath)).status, 404)
    assert.equal((await request(path, 'DELETE')).status, 409)
    assert.equal((await request(path + '/archive', 'POST', {})).status, 200)
    assert.equal((await request('/proposals')).data.some((row: any) => row.id === initial.data.id), false)
    assert.equal((await request('/proposals?archived=true')).data[0].contract.has_evidence, true)
    const raceDraft = await request('/proposals','POST',draft)
    const racePath = '/proposals/'+raceDraft.data.id
    const race = await request(racePath+'/publish','POST',{revision:1,validDays:7})
    const acceptInput = {token:race.data.token,versionId:race.data.version.id,decision:'accept',confirmed:true,representativeName:'Pessoa sintética'}
    const [removal, acceptance] = await Promise.all([
      request(racePath,'DELETE'), request('/public/decision','POST',acceptInput,''),
    ])
    assert.ok(
      (removal.status===200 && acceptance.status===404) ||
      (removal.status===409 && acceptance.status===200),
      'Só a remoção ou o aceite podem vencer',
    )
    if (removal.status===200) {
      assert.equal((await request('/public/read','POST',{token:race.data.token},'')).status,404)
      assert.equal((await request('/public/decision','POST',acceptInput,'')).status,404)
    } else assert.ok((await request(racePath)).data.contract)

    const [{ id: extraClient }] = await db.query("INSERT INTO clients(organization_id,name) VALUES($1,'Outro cliente sintético') RETURNING id", [org])
    const [{ id: externalClient }] = await db.query("INSERT INTO clients(organization_id,name) VALUES($1,'Cliente de outra carteira') RETURNING id", [external])
    const opportunity = async (clientId: string, amount: number, expectedClose: string, title: string) =>
      (await request('/crm/opportunities','POST',{client_id:clientId,title,amount,expected_close:expectedClose})).data
    const firstDeal = await opportunity(client, 1500, '2027-03-15', 'Oportunidade principal')
    const secondDeal = await opportunity(extraClient, 3000, '2027-04-01', 'Outra negociação')
    const lostDeal = await opportunity(client, 5000, '2027-04-20', 'Oportunidade perdida')
    await request('/crm/opportunities/' + lostDeal.id, 'PATCH', {stage:'lost'})
    const boardPage = (await request('/crm/opportunities?scope=open&sort=amount&limit=1')).data
    assert.equal(boardPage.total, 2)
    assert.equal(boardPage.items[0].id, secondDeal.id)
    assert.deepEqual(boardPage.summary.stages.qualification, { count: 2, value: 4500 })
    assert.equal((await request('/crm/opportunities?scope=open&sort=closing&limit=1')).data.items[0].id, firstDeal.id)
    const [{ id: foreignDeal }] = await db.query(
      "INSERT INTO opportunities(organization_id,client_id,title,amount,expected_close) VALUES($1,$2,'Oportunidade externa',500,(now() AT TIME ZONE 'America/Sao_Paulo')::date) RETURNING id",
      [external,externalClient],
    )
    const linkedInput = { ...draft, pipelineOpportunityId:firstDeal.id, draftKey:randomUUID() }
    assert.equal((await request('/proposals','POST',{ ...linkedInput, pipelineOpportunityId:foreignDeal })).status, 404)
    assert.equal((await request('/proposals','POST',{ ...linkedInput, pipelineOpportunityId:lostDeal.id })).status, 409)
    assert.equal((await request('/proposals','POST',{ ...linkedInput, clientId:extraClient })).status, 409)
    const linked = await request('/proposals','POST',linkedInput)
    assert.equal(linked.status,201)
    assert.equal((await request('/proposals/' + linked.data.id)).data.opportunity_id, firstDeal.id)
    assert.equal((await request('/proposals','POST',linkedInput)).data.id, linked.data.id)
    assert.equal((await request('/proposals','POST',{ ...linkedInput, pipelineOpportunityId:undefined })).status,409)
    const otherDraft = await request('/proposals','POST',{ ...draft, clientId:extraClient })
    assert.equal(otherDraft.status,201)
    const forClient = await request('/proposals?clientId=' + client)
    assert.ok(forClient.data.some((row: any) => row.id === linked.data.id))
    assert.ok(forClient.data.every((row: any) => row.client_id === client))
    assert.deepEqual((await request('/proposals?clientId=' + externalClient)).data, [])
    assert.deepEqual((await request('/proposals?clientId=' + client, 'GET', undefined, 'other')).data, [])

    await db.query("UPDATE opportunities SET expected_close=(now() AT TIME ZONE 'America/Sao_Paulo')::date WHERE organization_id=$1 AND id=$2", [org,firstDeal.id])
    await db.query("UPDATE opportunities SET stage='won',closed_at=now() WHERE organization_id=$1 AND id=$2", [org,secondDeal.id])
    const dashboard = (await request('/crm/opportunities?scope=open&dashboard=true&limit=1')).data
    assert.deepEqual(dashboard.summary.conversion, { won:1, lost:1 })
    assert.deepEqual(dashboard.summary.upcoming.map((item: any) => item.id), [firstDeal.id])
    assert.equal(dashboard.summary.open_count,1)
    const isolatedDashboard = (await request('/crm/opportunities?scope=open&dashboard=true&limit=1','GET',undefined,'external')).data
    assert.deepEqual(isolatedDashboard.summary.conversion, { won:0, lost:0 })
    assert.deepEqual(isolatedDashboard.summary.upcoming.map((item: any) => item.id), [foreignDeal])

    const pendingTask = await request('/crm/tasks?scope=pending&projectId='+formalized.data.project_id)
    assert.ok(pendingTask.data.items.some((task: any) => task.id === custom.data.id))
    await request(taskPath,'PATCH',{status:'done'})
    const afterDone = await request('/crm/tasks?scope=pending&projectId='+formalized.data.project_id)
    assert.ok(afterDone.data.items.every((task: any) => task.status !== 'done'))
    assert.equal(afterDone.data.total,pendingTask.data.total-1)
  } finally {
    await new Promise<void>(resolve => server ? server.close(() => resolve()) : resolve())
    await sql?.end({ timeout: 1 })
    await socket?.stop()
    await pg.close()
  }
})
