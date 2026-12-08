// Build both workspaces first. This test uses only an ephemeral database and loopback HTTP.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const fs = require('node:fs/promises')
const net = require('node:net')
const path = require('node:path')
const { Module } = require('node:module')
const express = require('express')
const postgres = require('postgres')
const bcrypt = require('bcryptjs')
const { PGlite } = require('@electric-sql/pglite')
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket')
const { chromium } = require(process.env.ABELHA_PLAYWRIGHT_MODULE || 'playwright')
require('./isolated-test-env.cjs')

const root = path.resolve(__dirname, '../..')
const source = path.join(root, 'backend/src/db')
const frontend = path.join(root, 'frontend/dist')
const growth = '/api/v1/prospecting/growth'
const password = 'synthetic fixture password for Growth only'

async function prepareDatabase(pg) {
  await pg.exec(await fs.readFile(path.join(source, 'homologation/bootstrap-empty.sql'), 'utf8'))
  const hash = await bcrypt.hash(password, 4)
  const [{ id, organization_id: organization }] = (await pg.query(`
    WITH org AS (INSERT INTO organizations(name) VALUES('Estúdio de teste') RETURNING id)
    INSERT INTO users(organization_id,name,email,password_hash)
    SELECT id,'Titular de teste','owner@example.invalid',$1 FROM org RETURNING id,organization_id
  `, [hash])).rows

  const migrations = path.join(source, 'migrations')
  const names = (await fs.readdir(migrations)).filter(name => /^202611(?:25|26|27|28|29|30)_.*\.sql$/.test(name)).sort()
  for (const name of [...names, '20261201_saas_lead_research.sql', '20261201_saas_growth.sql']) {
    if (name === '20261130_saas_lead_intelligence.sql') {
      await pg.query('INSERT INTO saas_platform_owner(organization_id,user_id) VALUES($1,$2)', [organization, id])
      await pg.query("INSERT INTO saas_organization_plans(organization_id,plan_code,source) VALUES($1,'pro','manual')", [organization])
    }
    await pg.exec(await fs.readFile(path.join(migrations, name), 'utf8'))
  }
  await pg.query(`
    INSERT INTO users(organization_id,name,email,password_hash,account_role)
    VALUES($1,'Outro proprietário','other@example.invalid',$2,'owner')
  `, [organization, hash])
  return organization
}

async function login(page, origin, email) {
  await page.goto(origin + '/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.waitForURL(origin + '/')
  const response = await page.request.get(origin + '/api/auth/session')
  assert.equal((await response.json()).user?.email, email)
}

async function post(page, origin, endpoint, data, status = 201) {
  const response = await page.request.post(origin + endpoint, {
    data, headers: { 'X-Abelha-Client': 'web' },
  })
  assert.equal(response.status(), status, endpoint + ': ' + await response.text())
  return response.json()
}

async function run() {
  const bootstrap = new PGlite()
  const originalFetch = globalThis.fetch
  const outbound = []
  let pg, wire, sql, server, browser, origin
  const checks = {}
  try {
    await bootstrap.exec('CREATE DATABASE abelha_homologacao')
    pg = new PGlite({ database: 'abelha_homologacao', loadDataDir: await bootstrap.dumpDataDir() })
    const organization = await prepareDatabase(pg)
    for (const name of Object.keys(process.env)) {
      if (/^(ABELHA_|AUTH_|VAPID_|EVOLUTION_|GITHUB_WEBHOOK|PRICE_|FRONTEND_URL)/.test(name)) delete process.env[name]
    }
    wire = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 })
    await wire.start()
    const databaseUrl = 'postgresql://postgres:postgres@' + wire.getServerConn() + '/postgres'
    Object.assign(process.env, {
      NODE_ENV: 'test', PORT: '0', DATABASE_URL: databaseUrl, ABELHA_REQUIRE_LOGIN: 'true',
      AUTH_SECRET: randomUUID() + randomUUID(), ABELHA_COMMERCIAL_ORGANIZATION_IDS: organization,
      ABELHA_COMMERCIAL_LINK_SECRET: randomUUID() + randomUUID(),
    })
    sql = postgres(databaseUrl, { ssl: false, max: 1 })
    const dbPath = require.resolve('../dist/db')
    const dbModule = new Module(dbPath)
    dbModule.filename = dbPath
    dbModule.loaded = true
    dbModule.exports = { db: sql }
    require.cache[dbPath] = dbModule
    globalThis.fetch = (input, options) => {
      const target = new URL(input instanceof Request ? input.url : String(input))
      if (origin && target.origin === origin) return originalFetch(input, options)
      outbound.push(target.hostname)
      return Promise.reject(new Error('Saída externa bloqueada pelo ensaio'))
    }
    const listen = express.application.listen
    express.application.listen = function (port, host, callback) {
      assert.equal(port, 0)
      assert.equal(host, '127.0.0.1')
      this.use(express.static(frontend))
      this.get('*', (req, res) => req.path.startsWith('/api/') ? res.sendStatus(404) : res.sendFile(path.join(frontend, 'index.html')))
      server = Reflect.apply(listen, this, [port, host, callback])
      return server
    }
    try { require('../dist/app') } finally { express.application.listen = listen }
    if (!server.listening) await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
    Object.assign(process.env, { AUTH_URL: origin, FRONTEND_URL: origin })
    require('../dist/auth.config').authConfig.logger = { error() {}, warn() {}, debug() {} }
    browser = await chromium.launch({ headless: true, executablePath: process.env.ABELHA_BROWSER_EXECUTABLE })
    const errors = []
    async function newPage() {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 }, timezoneId: 'America/Sao_Paulo',
        permissions: ['clipboard-read', 'clipboard-write'], serviceWorkers: 'block',
      })
      await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
      const page = await context.newPage()
      page.setDefaultTimeout(12000)
      page.on('pageerror', error => errors.push(error.message))
      return page
    }
    const page = await newPage()
    const other = await newPage()
    const heading = name => page.getByRole('heading', { name, exact: true })
    const button = name => page.getByRole('button', { name, exact: true })
    const opportunityButton = name => page.getByRole('region', { name: 'Oportunidade comercial' }).getByRole('button', { name, exact: true })
    async function waitForView(view, id) {
      const matches = url => url.searchParams.get('view') === view && (!id || url.searchParams.get('record') === id)
      await page.waitForURL(matches).catch(() => {
        throw Error('Navegação para ' + view + ' não confirmada. URL sintética: ' + page.url())
      })
    }
    assert.equal((await other.request.get(origin + growth)).status(), 401)
    await login(other, origin, 'other@example.invalid')
    assert.equal((await other.request.get(origin + growth)).status(), 403)
    await other.goto(origin + '/?view=growth')
    await other.getByText(/Growth está indisponível/).waitFor()
    checks.access = '401 anônimo, 403 outro proprietário da mesma organização, acesso do titular pela UI'
    console.log('PASS login e autorização')

    await login(page, origin, 'owner@example.invalid')
    await page.goto(origin + '/?view=growth')
    await heading('Abelha Growth').waitFor()
    await page.getByText(/Nenhuma oportunidade|Sem ações/).first().waitFor()
    checks.empty = true
    const client = await post(page, origin, '/api/v1/clients', { name: 'Oficina Horizonte' })
    const opportunity = await post(page, origin, '/api/v1/crm/opportunities', {
      client_id: client.id, title: 'Integração de pedidos', amount: 1200,
      expected_close: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    })
    const later = await post(page, origin, '/api/v1/crm/opportunities', {
      client_id: client.id, title: 'Revisar catálogo', amount: 500, expected_close: opportunity.expected_close.slice(0, 10),
    })
    await page.reload()
    await heading('Plano de ação').waitFor()
    const daily = page.getByRole('group', { name: 'Ações para Integração de pedidos' })
    const review = page.getByRole('group', { name: 'Ações para Revisar catálogo' })
    await review.getByRole('button', { name: 'Dispensar', exact: true }).click()
    await page.getByRole('status').filter({ hasText: 'Ação dispensada para Revisar catálogo' }).waitFor()
    const planned = await (await page.request.get(origin + growth)).json()
    assert.equal(planned.find(item => item.id === later.id)?.plan_state, 'dismissed')
    await daily.getByRole('button', { name: 'Iniciar', exact: true }).click()
    await waitForView('growth', opportunity.id)
    await heading('Abordagem').waitFor()
    checks.plan = true
    await page.goto(origin + '/?view=growth&record=' + opportunity.id)
    await heading('Diagnóstico comercial').waitFor()
    await heading('Hipótese comercial').waitFor()
    await opportunityButton('Cliente').click()
    await waitForView('clients', client.id)
    await page.goto(origin + '/?view=growth&record=' + opportunity.id)
    await opportunityButton('Pipeline').click()
    await waitForView('pipeline', opportunity.id)
    checks.crmPipeline = true
    console.log('PASS CRM e Pipeline')

    await page.goto(origin + '/?view=growth&record=' + opportunity.id)
    await button('Abordagem').click()
    await page.getByLabel('Serviço', { exact: true }).fill('Integração')
    await button('Preparar rascunho').click()
    const draft = page.getByRole('textbox', { name: 'Texto da versão' })
    await draft.waitFor()
    assert.match(await draft.inputValue(), /Oficina Horizonte/)
    await draft.fill('Texto sintético revisto após a primeira conversa.')
    const saved = page.waitForResponse(response => response.url().endsWith('/events') && response.request().method() === 'POST')
    await button('Salvar versão').click()
    assert.equal((await saved).status(), 200)
    await button('Copiar').click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'Texto sintético revisto após a primeira conversa.')
    checks.draft = true
    console.log('PASS geração, edição e cópia de rascunho')

    await button('Acompanhamento').click()
    const enrolled = page.waitForResponse(response => response.url().endsWith('/events') && response.request().postDataJSON()?.kind === 'enroll')
    await button('Vincular sequência').click()
    assert.equal((await enrolled).status(), 200)
    const interactionForm = page.locator('form').filter({ has: heading('Registrar interação') })
    await interactionForm.getByRole('combobox').first().selectOption('sent')
    await page.getByLabel('O que aconteceu?').fill('Conversa registrada no cenário sintético.')
    const logged = page.waitForResponse(response => response.url().endsWith('/events') && response.request().postDataJSON()?.kind === 'sent')
    await button('Confirmar registro').click()
    assert.equal((await logged).status(), 200)
    const agenda = await page.request.get(origin + '/api/v1/reminders')
    assert.equal(agenda.status(), 200)
    const agendaEntries = (await agenda.json()).filter(item => item.linkedType === 'growth' && item.linkedId === opportunity.id)
    assert.equal(agendaEntries.filter(item => !item.completed).length, 1)
    await button('Abrir Agenda').click()
    await waitForView('agenda')
    checks.agenda = true
    console.log('PASS Agenda')

    await page.goto(origin + '/?view=growth&record=' + opportunity.id)
    await button('Criar proposta').click()
    await heading('Cliente e projeto').waitFor()
    assert.equal(new URL(page.url()).searchParams.get('opportunity'), opportunity.id)
    const linkedClient = page.locator('.quote-connection')
    await linkedClient.getByText('Cliente vinculado',{exact:true}).waitFor()
    await linkedClient.getByText('Oficina Horizonte',{exact:true}).waitFor()
    await page.getByLabel('Objetivo do projeto').fill('Reduzir etapas do fluxo de pedidos.')
    await page.getByLabel('Briefing', { exact: true }).fill('Escopo sintético para validar a passagem à proposta.')
    await page.getByLabel('Investimento base (R$)').fill('1200')
    await button('Revisar orçamento').click()
    const created = page.waitForResponse(response => response.url().endsWith('/commercial/proposals') && response.request().method() === 'POST')
    await button('Gerar proposta').click()
    assert.equal((await created).status(), 201)
    const [proposal] = await sql`SELECT client_id, opportunity_id FROM quote_proposals WHERE opportunity_id = ${opportunity.id}`
    assert.equal(proposal?.client_id, client.id)
    checks.proposal = true
    console.log('PASS Calculadora e Propostas')

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      for (const theme of ['light', 'dark']) {
        await page.evaluate(value => localStorage.setItem('abelha-theme', value), theme)
        await page.goto(origin + '/?view=growth')
        await heading('Abelha Growth').waitFor()
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme)
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, width + ' px / ' + theme)
      }
    }
    checks.layout = '320, 390, 768 e 1440 px em tema claro e escuro'
    assert.deepEqual(errors, [])
    assert.deepEqual(outbound, [])
  } finally {
    globalThis.fetch = originalFetch
    const ownedPorts = [origin && new URL(origin).port, wire?.getServerConn()?.split(':').at(-1)].filter(Boolean)
    try { await browser?.close() } finally {
      try {
        if (server) {
          server.closeAllConnections()
          await new Promise(resolve => server.close(resolve))
        }
      } finally {
        try { await sql?.end({ timeout: 2 }) } finally {
          try { await wire?.stop() } finally {
            try { await pg?.close() } finally { await bootstrap.close() }
          }
        }
      }
    }
    for (const port of ownedPorts) {
      await new Promise((resolve, reject) => {
        const socket = net.connect({ host: '127.0.0.1', port: Number(port), timeout: 1000 })
        socket.once('error', error => error.code === 'ECONNREFUSED' ? resolve() : reject(error))
        socket.once('timeout', () => { socket.destroy(); reject(new Error('Porta temporária sem resposta: ' + port)) })
        socket.once('connect', () => { socket.destroy(); reject(new Error('Porta temporária ainda aberta: ' + port)) })
      })
    }
    console.log('Portas temporárias encerradas:', ownedPorts.join(', '))
  }
  console.log(JSON.stringify({ status: 'PASS', checks, outboundRequests: outbound.length }))
}

run().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
