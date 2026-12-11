import type { TransactionSql } from 'postgres'
import { db } from '../db'
import { businessDay, civilKey } from './crm'

const categories = ['services', 'subscriptions', 'products', 'other']
const frequencies = ['weekly', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'annual']
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export class FinanceInputError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export function financeId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new FinanceInputError('Identificador inválido.')
  return value
}

export function financeDate(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
    throw new FinanceInputError('Informe uma data válida.')
  }
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(+date) || civilKey(date) !== value) throw new FinanceInputError('Informe uma data válida.')
  return value
}

export function paymentDate(status: unknown, value: unknown) {
  if (status !== 'paid' && status !== 'open') throw new FinanceInputError('Situação inválida.')
  if (status === 'open') return null
  const today = businessDay()
  const paidAt = financeDate(value ?? today)
  if (paidAt > today) throw new FinanceInputError('A data do recebimento não pode estar no futuro.')
  return paidAt
}

function incomeFields(body: Record<string, unknown>) {
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const notes = typeof body.notes === 'string' ? body.notes.trim() || null : null
  const amount = typeof body.amount === 'string' || typeof body.amount === 'number' ? String(body.amount) : ''
  if (!description || description.length > 500) throw new FinanceInputError('Informe uma descrição de até 500 caracteres.')
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
    throw new FinanceInputError('Informe um valor positivo com até duas casas decimais.')
  }
  const category = String(body.category ?? '')
  if (!categories.includes(category)) throw new FinanceInputError('Categoria inválida.')
  if (notes && notes.length > 4000) throw new FinanceInputError('Use até 4.000 caracteres nas observações.')
  const clientId = body.clientId == null || body.clientId === '' ? null : financeId(body.clientId)
  return { description, notes, amount, category, clientId }
}

export function standaloneFields(body: Record<string, unknown>) {
  const status = String(body.status ?? '')
  return { ...incomeFields(body), dueDate: financeDate(body.dueDate), status, paidAt: paymentDate(status, body.paidAt) }
}

export function recurrenceFields(body: Record<string, unknown>) {
  const frequency = String(body.frequency ?? '')
  if (!frequencies.includes(frequency)) throw new FinanceInputError('Periodicidade inválida.')
  const firstDueDate = financeDate(body.firstDueDate)
  const endDate = body.endDate == null || body.endDate === '' ? null : financeDate(body.endDate)
  if (endDate && endDate < firstDueDate) throw new FinanceInputError('O encerramento deve ser igual ou posterior ao primeiro vencimento.')
  return { ...incomeFields(body), frequency, firstDueDate, endDate }
}

export async function checkIncomeClient(sql: TransactionSql, organizationId: string, clientId: string | null) {
  if (clientId === null) return
  const [client] = await sql`SELECT id FROM clients WHERE id = ${clientId} AND organization_id = ${organizationId} FOR KEY SHARE`
  if (!client) throw new FinanceInputError('Cliente não encontrado.', 404)
}

export async function generateRecurrence(sql: TransactionSql, id: string, organizationId: string, today: string) {
  await sql`
    SELECT generate_finance_receivables(id, organization_id, greatest(first_due_date, ${today}::date + 90))
    FROM finance_recurrences WHERE id = ${id} AND organization_id = ${organizationId}
  `
}

export async function financeGenerationTick(today = businessDay()) {
  await db.begin(async sql => {
    const rules = await sql`
      SELECT id, organization_id FROM finance_recurrences
      WHERE status = 'active' AND generated_through < ${today}::date + 90
        AND (end_date IS NULL OR generated_through < end_date)
      ORDER BY generated_through, id LIMIT 100 FOR UPDATE SKIP LOCKED
    `
    for (const rule of rules) await generateRecurrence(sql, rule.id, rule.organization_id, today)
  })
}

export function startFinanceGeneration() {
  let running = false
  async function tick() {
    if (running) return
    running = true
    try { await financeGenerationTick() }
    catch (error) { console.error('[finance] Falha ao gerar recorrências', (error as {code?: string}).code ?? '') }
    finally { running = false }
  }
  const timer = setInterval(() => void tick(), 60_000)
  timer.unref()
  void tick()
  return () => clearInterval(timer)
}
