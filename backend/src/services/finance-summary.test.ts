import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { Module } from 'node:module'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import express from 'express'
import postgres from 'postgres'

test('resumo financeiro classifica as despesas pelo mês civil do pagamento e mantém meses sem gastos', async () => {
  const pg = new PGlite()
  const socket = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0 })
  const databasePath = require.resolve('../db/index')
  const previousDatabase = require.cache[databasePath]
  let sql: ReturnType<typeof postgres> | undefined
  let server: ReturnType<express.Express['listen']> | undefined
  let listening = false
  try {
    process.env.NODE_ENV = 'test'
    process.env.AUTH_SECRET = 'synthetic-finance-fixture-secret-only'
    process.env.ABELHA_REQUIRE_LOGIN = 'false'
    process.env.DOTENV_CONFIG_PATH = 'missing-synthetic-finance-fixture.env'
    await pg.exec(readFileSync('src/db/schema.sql', 'utf8'))
    await pg.exec(readFileSync('src/db/migrations/20261210_finance_income.sql', 'utf8'))
    await pg.exec(`
      WITH org AS (INSERT INTO organizations(name) VALUES ('Carteira sintética') RETURNING id),
        period AS (SELECT date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date AS first_day)
      INSERT INTO expenses(organization_id, description, category, amount, expense_date, status, paid_at)
      SELECT org.id, entry.description, entry.category, entry.amount, entry.expense_day, entry.status, entry.paid_day
      FROM org CROSS JOIN period
      CROSS JOIN LATERAL (VALUES
        ('Ferramenta A', 'tools', 125.10, first_day - 1, 'paid', first_day),
        ('Ferramenta B', 'tools', 10.20, first_day, 'paid', first_day),
        ('Anúncio do mês', 'ads', 60.01, first_day, 'paid', first_day),
        ('Anúncio anterior', 'ads', 30.07, first_day - 1, 'paid', first_day - 1),
        ('Gasto planejado', 'services', 900, first_day, 'planned', null),
        ('Pagamento no próximo mês', 'services', 210, first_day, 'paid', (first_day + interval '1 month')::date)
      ) AS entry(description, category, amount, expense_day, status, paid_day)
    `)

    await socket.start()
    listening = true
    sql = postgres('postgresql://postgres:postgres@' + socket.getServerConn() + '/postgres', { ssl: false, max: 1 })
    const shim = new Module(databasePath)
    shim.filename = databasePath
    shim.loaded = true
    shim.exports = { db: sql }
    require.cache[databasePath] = shim

    const app = express()
    app.use('/api/v1/finance', (await import('../routes/finance')).default)
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const response = await fetch('http://127.0.0.1:' + address.port + '/api/v1/finance/summary', { signal: AbortSignal.timeout(5000) })
    assert.equal(response.status, 200)
    const summary = await response.json()
    assert.equal(summary.expensesMonth, 195.31)
    assert.equal(summary.balanceMonth, -195.31)
    assert.deepEqual(summary.expenseCategories, [
      { category: 'tools', amount: 135.30 },
      { category: 'ads', amount: 60.01 },
    ])
    assert.deepEqual(summary.monthly.map((month: { expenses: number }) => month.expenses), [0, 0, 0, 0, 30.07, 195.31])
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
    if (sql) await sql.end({ timeout: 2 })
    if (listening) await socket.stop()
    if (previousDatabase) require.cache[databasePath] = previousDatabase
    else delete require.cache[databasePath]
    await pg.close()
  }
})
