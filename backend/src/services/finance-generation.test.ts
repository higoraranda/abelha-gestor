import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('migration preserves contract balances and generates all cadences from the original date', async () => {
  const sql = new PGlite()
  try {
    await sql.exec(readFileSync('src/db/schema.sql', 'utf8'))
    await sql.exec(`
      INSERT INTO organizations (id, name) VALUES ('10000000-0000-4000-8000-000000000001', 'Carteira sintética');
      INSERT INTO clients(id, organization_id, name)
        SELECT '10000000-0000-4000-8000-000000000002', id, 'Cliente sintético' FROM organizations;
      INSERT INTO client_contracts (id, organization_id, client_id, service_name, gross_amount, final_amount,
        payment_method, development_start_date, development_end_date, contract_end_date)
        SELECT '10000000-0000-4000-8000-000000000003', organization_id, id, 'Serviço', 10.25, 10.25,
        'cash', '2024-01-01', '2024-01-01', '2024-12-31' FROM clients;
      INSERT INTO receivables (organization_id, client_id, contract_id, kind, description, amount, due_date, status, paid_at)
        SELECT organization_id, client_id, id, 'setup_installment', 'Contrato', 10.25, '2024-01-31', 'paid', '2024-01-31'
        FROM client_contracts;
    `)
    const original = (await sql.query('SELECT id, amount, kind, status, paid_at FROM receivables')).rows
    await sql.exec(readFileSync('src/db/migrations/20261210_finance_income.sql', 'utf8'))
    assert.deepEqual((await sql.query('SELECT id, amount, kind, status, paid_at FROM receivables')).rows, original)
    const scenarios = [
      ['weekly', '2024-01-31', '2024-02-16', ['2024-01-31', '2024-02-07', '2024-02-14']],
      ['biweekly', '2024-01-31', '2024-03-01', ['2024-01-31', '2024-02-14', '2024-02-28']],
      ['monthly', '2023-01-29', '2023-03-31', ['2023-01-29', '2023-02-28', '2023-03-29']],
      ['monthly', '2024-01-30', '2024-03-31', ['2024-01-30', '2024-02-29', '2024-03-30']],
      ['monthly', '2024-01-31', '2024-04-30', ['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']],
      ['quarterly', '2024-01-31', '2024-07-31', ['2024-01-31', '2024-04-30', '2024-07-31']],
      ['semiannual', '2024-08-31', '2025-08-31', ['2024-08-31', '2025-02-28', '2025-08-31']],
      ['annual', '2024-02-29', '2026-02-28', ['2024-02-29', '2025-02-28', '2026-02-28']],
    ] as const
    for (const [frequency, first, end, dates] of scenarios) {
      const { rows: [rule] } = await sql.query<{id: string; organization_id: string}>(`
        INSERT INTO finance_recurrences (organization_id, description, category, amount, frequency,
          first_due_date, end_date, effective_from, generated_through)
        SELECT id, 'Receita', 'services', 12.34, $1, $2::date, $3, $2, $2::date - 1 FROM organizations
        RETURNING id, organization_id
      `, [frequency, first, end])
      const generate = (through: string) => sql.query('SELECT generate_finance_receivables($1, $2, $3)', [rule.id, rule.organization_id, through])
      await generate(first)
      await Promise.all([generate(end), generate('2027-01-01')])
      await generate('2027-01-02')
      const { rows } = await sql.query(`SELECT due_date::text AS due, amount::text AS amount
        FROM receivables WHERE recurrence_id = $1 ORDER BY due_date`, [rule.id])
      assert.deepEqual(rows, dates.map(due => ({due, amount: '12.34'})), frequency + ' ' + first)
      await assert.rejects(sql.query(`
        INSERT INTO receivables (organization_id, recurrence_id, kind, description, amount, category, due_date)
        VALUES ($1, $2, 'recurring', 'Duplicada', 12.34, 'services', $3)
      `, [rule.organization_id, rule.id, first]), {code: '23505'})
    }
    await sql.exec(`
      UPDATE finance_recurrences SET status = 'cancelled';
      INSERT INTO finance_recurrences (organization_id, client_id, description, category, amount, frequency,
        first_due_date, effective_from, generated_through)
      SELECT c.organization_id, c.id, freq, 'services', 120.03, freq, '2024-01-31', '2024-01-31', '2024-01-30'
      FROM clients c CROSS JOIN unnest(ARRAY['weekly','biweekly','monthly','quarterly','semiannual','annual']) AS freq;
    `)
    const {rows: mrr} = await sql.query(`SELECT r.frequency, round(mrr.amount, 2)::text AS amount
      FROM finance_recurring_mrr mrr JOIN finance_recurrences r ON r.id = mrr.recurrence_id
      ORDER BY r.frequency`)
    assert.deepEqual(mrr, [
      { frequency: 'annual', amount: '10.00' }, { frequency: 'biweekly', amount: '260.07' },
      { frequency: 'monthly', amount: '120.03' }, { frequency: 'quarterly', amount: '40.01' },
      { frequency: 'semiannual', amount: '20.01' }, { frequency: 'weekly', amount: '520.13' },
    ])
    await sql.exec(`
      INSERT INTO receivables (organization_id, client_id, kind, description, amount, due_date, category)
      SELECT organization_id, id, 'standalone', 'Entrada com histórico', 18.27, '2024-01-31', 'services' FROM clients;
      DELETE FROM clients WHERE id = '10000000-0000-4000-8000-000000000002';
    `)
    assert.deepEqual((await sql.query(`SELECT client_id, amount::text FROM receivables WHERE kind = 'standalone'`)).rows,
      [{client_id:null,amount:'18.27'}])
    assert.deepEqual((await sql.query(`SELECT count(*)::int AS attached FROM finance_recurrences WHERE client_id IS NOT NULL`)).rows,
      [{attached:0}])
  } finally {
    await sql.close()
  }
})
