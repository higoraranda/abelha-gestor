import { Router, type Request, type Response } from 'express'
import { db } from '../db'
import { businessDay, civilKey } from '../services/crm'
import { mapReceivable } from '../services/contract-store'
import {
  checkIncomeClient, financeId, FinanceInputError, generateRecurrence,
  recurrenceFields, standaloneFields,
} from '../services/finance-income'

const router = Router()

function endpoint(action: (req: Request, res: Response) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try { await action(req, res) }
    catch (error) {
      if (error instanceof FinanceInputError) {
        res.status(error.status).json({ error: error.message })
        return
      }
      console.error('[finance] Falha ao processar entrada', (error as {code?: string}).code ?? '')
      res.status(500).json({ error: 'Não foi possível processar a operação financeira.' })
    }
  }
}

function mapRecurrence(row: Record<string, any>) {
  return {
    id: row.id, clientId: row.client_id, clientName: row.client_name,
    description: row.description, amount: Number(row.amount), category: row.category,
    firstDueDate: civilKey(row.first_due_date), endDate: row.end_date ? civilKey(row.end_date) : null,
    frequency: row.frequency, notes: row.notes, status: row.status,
  }
}

router.get('/income-clients', endpoint(async (req, res) => {
  res.json(await db`
    SELECT id, name FROM clients WHERE organization_id = ${req.organizationId!}
    ORDER BY name NULLS LAST, id
  `)
}))

router.post('/income', endpoint(async (req, res) => {
  const org = req.organizationId!
  const input = standaloneFields(req.body ?? {})
  const row = await db.begin(async sql => {
    await checkIncomeClient(sql, org, input.clientId)
    const [created] = await sql`
      INSERT INTO receivables (organization_id, client_id, kind, description, amount, due_date, status, paid_at, category, notes)
      VALUES (${org}, ${input.clientId}, 'standalone', ${input.description}, ${input.amount}, ${input.dueDate},
        ${input.status}, ${input.paidAt}, ${input.category}, ${input.notes})
      RETURNING *
    `
    return created
  })
  res.status(201).json(mapReceivable(row))
}))

router.patch('/income/:id', endpoint(async (req, res) => {
  const org = req.organizationId!
  const id = financeId(req.params.id)
  const input = standaloneFields(req.body ?? {})
  const row = await db.begin(async sql => {
    await checkIncomeClient(sql, org, input.clientId)
    const [updated] = await sql`
      UPDATE receivables
      SET client_id = ${input.clientId}, description = ${input.description}, amount = ${input.amount},
        due_date = ${input.dueDate}, status = ${input.status}, paid_at = ${input.paidAt},
        category = ${input.category}, notes = ${input.notes}, updated_at = now()
      WHERE id = ${id} AND organization_id = ${org} AND kind = 'standalone' AND status <> 'cancelled'
      RETURNING *
    `
    return updated
  })
  if (!row) throw new FinanceInputError('Entrada não encontrada.', 404)
  res.json(mapReceivable(row))
}))

router.delete('/income/:id', endpoint(async (req, res) => {
  const [row] = await db`
    UPDATE receivables SET status = 'cancelled', updated_at = now()
    WHERE id = ${financeId(req.params.id)} AND organization_id = ${req.organizationId!} AND kind = 'standalone'
    RETURNING id
  `
  if (!row) throw new FinanceInputError('Entrada não encontrada.', 404)
  res.sendStatus(204)
}))

router.get('/recurrences', endpoint(async (req, res) => {
  const rows = await db`
    SELECT r.*, c.name AS client_name FROM finance_recurrences r
    LEFT JOIN clients c ON c.id = r.client_id AND c.organization_id = r.organization_id
    WHERE r.organization_id = ${req.organizationId!}
    ORDER BY r.status = 'cancelled', r.created_at DESC
  `
  res.json(rows.map(mapRecurrence))
}))

router.post('/recurrences', endpoint(async (req, res) => {
  const org = req.organizationId!
  const input = recurrenceFields(req.body ?? {})
  const row = await db.begin(async sql => {
    await checkIncomeClient(sql, org, input.clientId)
    const [created] = await sql`
      INSERT INTO finance_recurrences (organization_id, client_id, description, amount, category, frequency,
        first_due_date, end_date, effective_from, generated_through, notes)
      VALUES (${org}, ${input.clientId}, ${input.description}, ${input.amount}, ${input.category}, ${input.frequency},
        ${input.firstDueDate}, ${input.endDate}, ${input.firstDueDate}, ${input.firstDueDate}::date - 1, ${input.notes})
      RETURNING *
    `
    await generateRecurrence(sql, created.id, org, businessDay())
    return created
  })
  res.status(201).json(mapRecurrence(row))
}))

router.patch('/recurrences/:id', endpoint(async (req, res) => {
  const body = req.body ?? {}
  const action = body.action
  if (!['edit', 'pause', 'resume', 'cancel'].includes(action)) throw new FinanceInputError('Operação inválida.')
  const input = action === 'edit' ? recurrenceFields(body) : null
  const id = financeId(req.params.id)
  const org = req.organizationId!
  const today = businessDay()
  const row = await db.begin(async sql => {
    if (input) await checkIncomeClient(sql, org, input.clientId)
    const [current] = await sql`SELECT * FROM finance_recurrences WHERE id = ${id} AND organization_id = ${org} FOR UPDATE`
    if (!current) throw new FinanceInputError('Recorrência não encontrada.', 404)
    if (current.status === 'cancelled' || (action === 'pause' && current.status !== 'active') ||
        (action === 'resume' && (current.status !== 'paused' || (current.end_date && civilKey(current.end_date) < today)))) {
      throw new FinanceInputError('A situação atual não permite esta operação.', 409)
    }

    // Catch up any elapsed dates using the original settings before changing future projections.
    if (current.status === 'active') {
      await sql`SELECT generate_finance_receivables(${id}, ${org}, ${today}::date - 1)`
    }
    await sql`
      UPDATE receivables SET status = 'cancelled', updated_at = now()
      WHERE recurrence_id = ${id} AND organization_id = ${org} AND due_date >= ${today} AND status = 'open'
    `
    if (input && (input.firstDueDate !== civilKey(current.first_due_date) || input.frequency !== current.frequency)) {
      const [confirmed] = await sql`
        SELECT id FROM receivables WHERE recurrence_id = ${id} AND organization_id = ${org}
          AND due_date >= ${today} AND status = 'paid' LIMIT 1
      `
      if (confirmed) throw new FinanceInputError('Há recebimentos antecipados. Reabra-os antes de mudar o calendário.', 409)
    }

    const status = action === 'pause' ? 'paused' : action === 'resume' ? 'active' : action === 'cancel' ? 'cancelled' : current.status
    const [updated] = await sql`
      UPDATE finance_recurrences SET status = ${status}, updated_at = now(),
        effective_from = ${today}, generated_through = ${today}::date - 1
        ${input ? sql`, client_id = ${input.clientId}, description = ${input.description}, amount = ${input.amount},
          category = ${input.category}, frequency = ${input.frequency}, first_due_date = ${input.firstDueDate},
          end_date = ${input.endDate}, notes = ${input.notes}` : sql``}
      WHERE id = ${id} AND organization_id = ${org}
      RETURNING *
    `
    if (status === 'active') await generateRecurrence(sql, id, org, today)
    return updated
  })
  res.json(mapRecurrence(row))
}))

export default router
