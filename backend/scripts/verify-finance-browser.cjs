// Run after building both workspaces. Requires a local Playwright installation and Chromium.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const { readFile } = require('node:fs/promises')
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

async function assertReleased(port) {
  if (!port) return
  await new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    socket.once('error', error => error.code === 'ECONNREFUSED' ? resolve() : reject(error))
    socket.once('connect', () => { socket.destroy(); reject(Error('Porta temporária ainda ativa: ' + port)) })
  })
}

async function run() {
  const pg = new PGlite()
  let wire, database, server, browser, appPort, dbPort
  try {
    const root = path.join(__dirname, '../src/db')
    await pg.exec(await readFile(path.join(root, 'schema.sql'), 'utf8'))
    const email = 'finance-browser@example.invalid'
    const password = 'synthetic finance browser password'
    await pg.query(`
      WITH org AS (INSERT INTO organizations(name) VALUES('Carteira financeira sintética') RETURNING id)
      INSERT INTO users(organization_id,name,email,password_hash) SELECT id,'Titular sintético',$1,$2 FROM org
    `, [email, await bcrypt.hash(password, 4)])
    for (const migration of [
      '20261105_personal_crm', '20261111_personal_platform', '20261125_account_invites',
      '20261125_password_reset', '20261125_quote_models', '20261125_signup_email', '20261126_member_modules',
      '20261126_quote_proposals', '20261127_managed_accounts', '20261127_project_pipeline',
      '20261127_quote_proposal_decisions', '20261129_quote_proposal_workflow',
      '20261130_commercial_flow', '20261130_saas_foundation', '20261206_private_beta', '20261210_finance_income',
    ]) await pg.exec(await readFile(path.join(root, 'migrations', migration + '.sql'), 'utf8'))

    await pg.exec(`INSERT INTO clients(organization_id, name) SELECT id, 'Cliente sintético' FROM organizations`)

    wire = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 })
    await wire.start()
    dbPort = Number(wire.getServerConn().split(':').at(-1))
    const databaseUrl = 'postgres://synthetic:synthetic@' + wire.getServerConn() + '/postgres'
    for (const name of Object.keys(process.env)) {
      if (/^(ABELHA_|AUTH_|VAPID_|EVOLUTION_|GITHUB_WEBHOOK|PRICE_|FRONTEND_URL)/.test(name) &&
        !['ABELHA_PLAYWRIGHT_MODULE', 'ABELHA_BROWSER_EXECUTABLE'].includes(name)) delete process.env[name]
    }
    Object.assign(process.env, { NODE_ENV: 'test', PORT: '0', DATABASE_URL: databaseUrl,
      AUTH_SECRET: randomUUID() + randomUUID(), ABELHA_REQUIRE_LOGIN: 'true' })
    database = postgres(databaseUrl, { ssl: false, max: 1 })
    const dbPath = require.resolve('../dist/db')
    const shim = new Module(dbPath)
    shim.filename = dbPath
    shim.loaded = true
    shim.exports = { db: database }
    require.cache[dbPath] = shim
    const listen = express.application.listen
    const frontend = path.join(__dirname, '../../frontend/dist')
    express.application.listen = function (...args) {
      assert.deepEqual(args.slice(0, 2), [0, '127.0.0.1'])
      this.use(express.static(frontend))
      this.get('*', (req, res) => req.path.startsWith('/api/') ? res.sendStatus(404) : res.sendFile(path.join(frontend, 'index.html')))
      server = Reflect.apply(listen, this, args)
      return server
    }
    try { require('../dist/app') } finally { express.application.listen = listen }
    if (!server.listening) await once(server, 'listening')
    appPort = server.address().port
    const origin = 'http://127.0.0.1:' + appPort
    Object.assign(process.env, { FRONTEND_URL: origin })
    const externalFetch = globalThis.fetch
    globalThis.fetch = (input, options) => {
      const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
      assert.equal(url.origin, origin, 'A fixture não faz chamadas externas')
      return externalFetch(input, options)
    }

    browser = await chromium.launch({ headless: true, executablePath: process.env.ABELHA_BROWSER_EXECUTABLE })
    for (const [width, colorScheme] of [[1440, 'light'], [390, 'dark']]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme, serviceWorkers: 'block' })
      try {
        await context.addInitScript(theme => localStorage.setItem('abelha-theme', theme), colorScheme)
        await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort())
        const page = await context.newPage()
        const errors = []
        page.on('pageerror', error => errors.push(error.message))
        page.setDefaultTimeout(10_000)
        await page.goto(origin + '/login')
        await page.getByLabel('Email', { exact: true }).fill(email)
        await page.getByLabel('Senha', { exact: true }).fill(password)
        await page.getByRole('button', { name: 'Entrar', exact: true }).click()
        await page.waitForURL(origin + '/')
        await page.goto(origin + '/?view=finance')
        await page.getByRole('heading', { name: 'Financeiro', exact: true }).waitFor()
        const dialog = page.getByRole('dialog')
        const standalone = 'Entrada de teste ' + width
        const recurring = 'Recorrência de teste ' + width
        const row = text => page.getByRole('listitem').filter({ hasText: text })
        const charge = text => page.getByRole('button', { name: text, exact: true })
        const open = name => page.getByRole('button', { name, exact: true }).click()
        const tab = name => page.getByRole('tab', { name, exact: true }).click()
        const confirm = name => dialog.getByRole('button', { name, exact: true }).click()

        await open('Registrar entrada')
        await dialog.getByLabel('Descrição').fill(standalone)
        await dialog.getByLabel('Valor', { exact: true }).fill('129,55')
        await dialog.getByLabel('Cliente').getByRole('option', { name: 'Cliente sintético' }).waitFor({ state: 'attached' })
        await dialog.getByLabel('Cliente').selectOption({ label: 'Cliente sintético' })
        await confirm('Registrar entrada')
        await charge(standalone).click()
        await confirm('Dar baixa')
        await confirm('Confirmar pagamento')
        await dialog.getByText('Recebimento registrado.', { exact: true }).waitFor()
        await page.reload()
        await charge(standalone).click()
        await confirm('Reabrir')
        await confirm('Reabrir cobrança')
        await dialog.getByText('Cobrança reaberta.', { exact: true }).waitFor()
        await confirm('Fechar')

        await open('Nova recorrência')
        await dialog.getByLabel('Descrição').fill(recurring)
        await dialog.getByLabel('Valor por ocorrência').fill('600,01')
        await confirm('Nova recorrência')
        await row(recurring).getByRole('button', { name: 'Pausar' }).click()
        await confirm('Confirmar')
        await row(recurring).getByRole('button', { name: 'Reativar' }).click()
        await confirm('Confirmar')
        await row(recurring).getByRole('button', { name: 'Pausar' }).waitFor()
        await tab('Entradas')
        await page.getByRole('tabpanel', { name: 'Entradas' }).getByLabel('Origem').selectOption('recurring')
        await charge(recurring).first().waitFor()
        const viewport = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > innerWidth,
          scheme: getComputedStyle(document.documentElement).colorScheme,
          outside: [...document.querySelectorAll('.finance-hub, .finance-hub *')]
            .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
            .slice(0, 15)
            .map(element => [element.tagName, element.getAttribute('class'), Math.round(element.getBoundingClientRect().right)]),
        }))
        assert.equal(viewport.overflow, false, JSON.stringify(viewport.outside))
        assert.equal(viewport.scheme, colorScheme)
        await tab('Recorrências')
        await row(recurring).getByRole('button', { name: 'Cancelar recorrência' }).click()
        await confirm('Confirmar')
        await row(recurring).getByText('Cancelada', { exact: true }).waitFor()
        await tab('Clientes')
        await page.getByRole('button', { name: 'Cliente sintético', exact: true }).click()
        await open('Extrato / imprimir')
        await dialog.last().getByRole('cell', { name: new RegExp(standalone) }).waitFor()
        assert.deepEqual(errors, [])
        console.log(`Financeiro: Chromium ${width}px, tema ${colorScheme}, criação, baixa, reabertura, atualização, recorrência, filtros e extrato.`)
      } finally {
        await context.close()
      }
    }
  } finally {
    if (browser) await browser.close()
    if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    if (database) await database.end()
    if (wire) await wire.stop()
    await pg.close()
    await Promise.all([assertReleased(appPort), assertReleased(dbPort)])
    console.log('Navegador, servidor e SQL temporários encerrados. Portas liberadas.')
  }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
