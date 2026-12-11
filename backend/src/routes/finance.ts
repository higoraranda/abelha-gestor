import { Router } from "express"
import { ownerOrBeta } from "../middleware/beta-access"
import { tenantMiddleware } from "../middleware/tenant"
import { mutationGuard } from '../middleware/mutation-guard'
import { db } from "../db/index"
import { businessDay } from "../services/crm"
import { mapReceivable } from "../services/contract-store"
import { financeDate, financeId, FinanceInputError, paymentDate } from "../services/finance-income"
import incomeRouter from "./finance-income"

const router = Router()
router.use(ownerOrBeta('finance'), tenantMiddleware, mutationGuard)
router.use(incomeRouter)

const EXPENSE_CATEGORIES = new Set(["subscriptions", "ads", "tools", "taxes", "services", "infrastructure", "other"])

function mapExpense(row: Record<string, any>) {
  return {
    id: row.id,
    organizationId: row.organization_id,
    description: row.description,
    category: row.category,
    amount: Number(row.amount),
    expenseDate: row.expense_date,
    status: row.status,
    paidAt: row.paid_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

router.get("/summary", async (req, res) => {
  const orgId = req.organizationId!
  try {
    const [totals] = await db`
      WITH expense_categories AS (
        SELECT category, SUM(amount) AS amount FROM expenses
        WHERE organization_id = ${orgId} AND status = 'paid'
          AND paid_at >= date_trunc('month', NOW() AT TIME ZONE 'America/Sao_Paulo')
          AND paid_at < date_trunc('month', NOW() AT TIME ZONE 'America/Sao_Paulo') + interval '1 month'
        GROUP BY category
      )
      SELECT
        COALESCE(SUM(amount) FILTER (
          WHERE status = 'paid' AND paid_at >= date_trunc('month', (NOW() AT TIME ZONE 'America/Sao_Paulo')::date)
            AND paid_at < date_trunc('month', (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) + interval '1 month'
        ), 0) AS received_month,
        COALESCE(SUM(amount) FILTER (WHERE status = 'open' AND due_date >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date), 0) AS open_amount,
        COALESCE(SUM(amount) FILTER (WHERE status = 'open' AND due_date < (NOW() AT TIME ZONE 'America/Sao_Paulo')::date), 0) AS overdue_amount,
        COALESCE(SUM(amount) FILTER (WHERE status <> 'cancelled'), 0) AS projected_total,
        COALESCE((
          SELECT SUM(cc.monthly_fee)
          FROM client_contracts cc
          WHERE cc.organization_id = ${orgId}
            AND cc.status = 'active'
            AND cc.monthly_fee > 0
            AND cc.development_end_date <= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date
            AND cc.contract_end_date >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date
        ), 0) + COALESCE((
          SELECT round(SUM(amount), 2) FROM finance_recurring_mrr WHERE organization_id = ${orgId}
        ), 0) AS active_mrr,
        COALESCE((SELECT SUM(amount) FROM expense_categories), 0) AS expenses_month,
        COALESCE((SELECT json_agg(expense_categories ORDER BY amount DESC, category) FROM expense_categories), '[]') AS expense_categories
      FROM receivables WHERE organization_id = ${orgId}
    `
    const monthly = await db`
      WITH months AS (
        SELECT generate_series(
          date_trunc('month', (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) - interval '5 months',
          date_trunc('month', (NOW() AT TIME ZONE 'America/Sao_Paulo')::date), interval '1 month'
        )::date AS month
      )
      SELECT months.month,
        COALESCE((SELECT SUM(r.amount) FROM receivables r
          WHERE r.organization_id = ${orgId} AND r.status = 'paid'
            AND date_trunc('month', r.paid_at) = months.month), 0) AS received,
        COALESCE((SELECT SUM(r.amount) FROM receivables r
          WHERE r.organization_id = ${orgId} AND r.status <> 'cancelled'
            AND date_trunc('month', r.due_date) = months.month), 0) AS projected,
        COALESCE((SELECT SUM(e.amount) FROM expenses e
          WHERE e.organization_id = ${orgId} AND e.status = 'paid'
            AND e.paid_at >= months.month AND e.paid_at < months.month + interval '1 month'), 0) AS expenses
      FROM months ORDER BY months.month
    `
    const receivedMonth = Number(totals.received_month)
    const expensesMonth = Number(totals.expenses_month)
    res.json({
      receivedMonth,
      openAmount: Number(totals.open_amount),
      overdueAmount: Number(totals.overdue_amount),
      projectedTotal: Number(totals.projected_total),
      activeMrr: Number(totals.active_mrr),
      expensesMonth,
      balanceMonth: (Math.round(receivedMonth * 100) - Math.round(expensesMonth * 100)) / 100,
      expenseCategories: totals.expense_categories,
      monthly: monthly.map((row) => ({
        month: row.month, received: Number(row.received), projected: Number(row.projected), expenses: Number(row.expenses),
      })),
    })
  } catch (error) {
    console.error("[finance] GET /summary", error)
    res.status(500).json({ error: "Erro ao carregar o resumo financeiro" })
  }
})

router.get("/clients", async (req, res) => {
  const orgId = req.organizationId!
  const search = String(req.query.search ?? "").trim()
  try {
    const rows = await db`
      SELECT
        cl.id AS client_id,
        cl.name AS client_name,
        cl.email,
        cl.whatsapp,
        COALESCE((SELECT STRING_AGG(DISTINCT cc.service_name, ', ' ORDER BY cc.service_name)
          FROM client_contracts cc
          WHERE cc.client_id = cl.id AND cc.organization_id = ${orgId}), '') AS service_names,
        COALESCE((SELECT SUM(r.amount) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId} AND r.status <> 'cancelled'), 0) AS total_amount,
        COALESCE((SELECT SUM(r.amount) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId} AND r.status = 'paid'), 0) AS paid_amount,
        COALESCE((SELECT SUM(r.amount) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId} AND r.status = 'open'), 0) AS remaining_amount,
        COALESCE((SELECT SUM(r.amount) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId}
            AND r.status = 'open' AND r.due_date < (NOW() AT TIME ZONE 'America/Sao_Paulo')::date), 0) AS overdue_amount,
        COALESCE((SELECT SUM(cc.monthly_fee) FROM client_contracts cc
          WHERE cc.client_id = cl.id AND cc.organization_id = ${orgId}
            AND cc.status = 'active' AND cc.monthly_fee > 0
            AND cc.development_end_date <= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date AND cc.contract_end_date >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date), 0)
          + COALESCE((SELECT round(SUM(amount), 2) FROM finance_recurring_mrr
            WHERE organization_id = ${orgId} AND client_id = cl.id), 0) AS active_mrr,
        (SELECT MIN(r.due_date) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId} AND r.status = 'open') AS next_due_date
      FROM clients cl
      WHERE cl.organization_id = ${orgId}
        AND (EXISTS (SELECT 1 FROM client_contracts cc WHERE cc.client_id = cl.id AND cc.organization_id = ${orgId})
          OR EXISTS (SELECT 1 FROM receivables r WHERE r.client_id = cl.id AND r.organization_id = ${orgId}))
        ${search ? db`AND (
          cl.name ILIKE ${`%${search}%`} OR cl.email ILIKE ${`%${search}%`} OR cl.whatsapp ILIKE ${`%${search}%`}
          OR EXISTS (SELECT 1 FROM client_contracts cc WHERE cc.client_id = cl.id AND cc.organization_id = ${orgId} AND cc.service_name ILIKE ${`%${search}%`})
        )` : db``}
      ORDER BY
        (SELECT COALESCE(SUM(r.amount), 0) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId} AND r.status = 'open' AND r.due_date < (NOW() AT TIME ZONE 'America/Sao_Paulo')::date) DESC,
        (SELECT COALESCE(SUM(r.amount), 0) FROM receivables r
          WHERE r.client_id = cl.id AND r.organization_id = ${orgId} AND r.status = 'open') DESC,
        cl.name NULLS LAST
    `
    res.json(rows.map((row) => ({
      clientId: row.client_id,
      clientName: row.client_name,
      email: row.email,
      whatsapp: row.whatsapp,
      serviceNames: row.service_names,
      totalAmount: Number(row.total_amount),
      paidAmount: Number(row.paid_amount),
      remainingAmount: Number(row.remaining_amount),
      overdueAmount: Number(row.overdue_amount),
      activeMrr: Number(row.active_mrr),
      nextDueDate: row.next_due_date,
    })))
  } catch (error) {
    console.error("[finance] GET /clients", error)
    res.status(500).json({ error: "Erro ao carregar clientes do financeiro" })
  }
})

router.get("/clients/:clientId", async (req, res) => {
  const orgId = req.organizationId!
  const clientId = req.params.clientId
  try {
    const [client] = await db`
      SELECT id, name, email, whatsapp FROM clients
      WHERE id = ${clientId} AND organization_id = ${orgId}
    `
    if (!client) return res.status(404).json({ error: "Cliente não encontrado" })

    const rows = await db`
      SELECT r.*, COALESCE(cc.service_name, r.description) AS service_name
      FROM receivables r
      LEFT JOIN client_contracts cc ON cc.id = r.contract_id AND cc.organization_id = ${orgId}
      WHERE r.client_id = ${clientId} AND r.organization_id = ${orgId}
      ORDER BY r.due_date ASC, r.created_at ASC
    `
    const receivables = rows.map((row) => ({ ...mapReceivable(row), clientName: client.name, serviceName: row.service_name }))
    const activeMrrRows = await db`
      SELECT
        COALESCE((SELECT SUM(monthly_fee) FROM client_contracts
          WHERE client_id = ${clientId} AND organization_id = ${orgId}
            AND status = 'active' AND development_end_date <= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date AND contract_end_date >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date), 0)
          + COALESCE((SELECT round(SUM(amount), 2) FROM finance_recurring_mrr
            WHERE organization_id = ${orgId} AND client_id = ${clientId}), 0) AS active_mrr,
        COALESCE((SELECT STRING_AGG(DISTINCT service_name, ', ' ORDER BY service_name) FROM client_contracts
          WHERE client_id = ${clientId} AND organization_id = ${orgId} AND status <> 'cancelled'), '') AS service_names
    `
    const total = (statuses: string[]) => receivables.reduce((cents, item) =>
      cents + (statuses.includes(item.status) ? Math.round(item.amount * 100) : 0), 0) / 100
    const totalAmount = total(["open", "overdue", "paid"])
    const paidAmount = total(["paid"])
    const remainingAmount = total(["open", "overdue"])
    const overdueAmount = total(["overdue"])
    const nextDueDate = receivables.find((item) => item.status === "open" || item.status === "overdue")?.dueDate ?? null

    res.json({
      clientId: client.id,
      clientName: client.name,
      email: client.email,
      whatsapp: client.whatsapp,
      serviceNames: activeMrrRows[0]?.service_names ?? "",
      totalAmount,
      paidAmount,
      remainingAmount,
      overdueAmount,
      activeMrr: Number(activeMrrRows[0]?.active_mrr ?? 0),
      nextDueDate,
      receivables,
    })
  } catch (error) {
    console.error("[finance] GET /clients/:clientId", error)
    res.status(500).json({ error: "Erro ao carregar ficha financeira do cliente" })
  }
})

router.get("/expenses", async (req, res) => {
  const orgId = req.organizationId!
  const search = String(req.query.search ?? "").trim()
  const category = String(req.query.category ?? "all")
  const status = String(req.query.status ?? "all")
  try {
    const from = req.query.from ? financeDate(req.query.from) : null
    const to = req.query.to ? financeDate(req.query.to) : null
    if (from && to && from > to) throw new FinanceInputError('Escolha um período válido.')
    const rows = await db`
      SELECT * FROM expenses
      WHERE organization_id = ${orgId}
        ${search ? db`AND (description ILIKE ${`%${search}%`} OR notes ILIKE ${`%${search}%`})` : db``}
        ${category !== "all" && EXPENSE_CATEGORIES.has(category) ? db`AND category = ${category}` : db``}
        ${status === "paid" || status === "planned" ? db`AND status = ${status}` : db``}
        ${from ? db`AND expense_date >= ${from}` : db``}
        ${to ? db`AND expense_date <= ${to}` : db``}
      ORDER BY expense_date DESC, created_at DESC
      LIMIT 500
    `
    res.json(rows.map(mapExpense))
  } catch (error) {
    if (error instanceof FinanceInputError) return res.status(error.status).json({ error: error.message })
    console.error("[finance] GET /expenses", error)
    res.status(500).json({ error: "Erro ao carregar gastos" })
  }
})

router.post("/expenses", async (req, res) => {
  const orgId = req.organizationId!
  const description = String(req.body.description ?? "").trim()
  const category = String(req.body.category ?? "other")
  const amount = Number(req.body.amount)
  const expenseDate = String(req.body.expenseDate ?? "")
  const status = req.body.status === "planned" ? "planned" : "paid"
  const notes = String(req.body.notes ?? "").trim() || null
  if (!description) return res.status(400).json({ error: "Informe a descrição do gasto" })
  if (!EXPENSE_CATEGORIES.has(category)) return res.status(400).json({ error: "Categoria inválida" })
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "Informe um valor válido" })
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) return res.status(400).json({ error: "Informe a data do gasto" })
  try {
    const [row] = await db`
      INSERT INTO expenses (organization_id, description, category, amount, expense_date, status, paid_at, notes)
      VALUES (${orgId}, ${description}, ${category}, ${amount}, ${expenseDate}, ${status}, ${status === "paid" ? expenseDate : null}, ${notes})
      RETURNING *
    `
    res.status(201).json(mapExpense(row))
  } catch (error) {
    console.error("[finance] POST /expenses", error)
    res.status(500).json({ error: "Erro ao registrar gasto" })
  }
})

router.patch("/expenses/:expenseId", async (req, res) => {
  const orgId = req.organizationId!
  const status = req.body.status
  if (status !== "paid" && status !== "planned") return res.status(400).json({ error: "Situação inválida" })
  const paidAt = status === "paid" ? (req.body.paidAt || businessDay()) : null
  try {
    const [row] = await db`
      UPDATE expenses SET status = ${status}, paid_at = ${paidAt}, updated_at = NOW()
      WHERE id = ${req.params.expenseId} AND organization_id = ${orgId}
      RETURNING *
    `
    if (!row) return res.status(404).json({ error: "Gasto não encontrado" })
    res.json(mapExpense(row))
  } catch (error) {
    console.error("[finance] PATCH /expenses/:expenseId", error)
    res.status(500).json({ error: "Erro ao atualizar gasto" })
  }
})

router.get("/receivables", async (req, res) => {
  const orgId = req.organizationId!
  const search = String(req.query.search ?? "").trim()
  const status = String(req.query.status ?? "all")
  const from = String(req.query.from ?? "").trim()
  const to = String(req.query.to ?? "").trim()
  const descending = req.query.order === "desc"
  try {
    if (from) financeDate(from)
    if (to) financeDate(to)
    if (from && to && from > to) throw new FinanceInputError('Escolha um período válido.')
    const withoutClient = req.query.clientId === 'none'
    const clientId = req.query.clientId && !withoutClient ? financeId(req.query.clientId) : null
    const origin = req.query.origin
    const category = String(req.query.category ?? '')
    const page = req.query.page == null ? null : Number(req.query.page)
    if (page !== null && (!Number.isSafeInteger(page) || page < 1 || page > 100000)) throw new FinanceInputError('Página inválida.')
    const rows = await db`
      SELECT r.*, cl.name AS client_name, COALESCE(cc.service_name, r.description) AS service_name
      FROM receivables r
      LEFT JOIN clients cl ON cl.id = r.client_id AND cl.organization_id = ${orgId}
      LEFT JOIN client_contracts cc ON cc.id = r.contract_id AND cc.organization_id = ${orgId}
      WHERE r.organization_id = ${orgId}
        ${search ? db`AND (cl.name ILIKE ${`%${search}%`} OR cc.service_name ILIKE ${`%${search}%`}
          OR r.description ILIKE ${`%${search}%`})` : db``}
        ${clientId ? db`AND r.client_id = ${clientId}` : db``}
        ${withoutClient ? db`AND r.client_id IS NULL` : db``}
        ${origin === 'contract' ? db`AND r.contract_id IS NOT NULL` : db``}
        ${origin === 'standalone' || origin === 'recurring' ? db`AND r.kind = ${origin}` : db``}
        ${category ? db`AND r.category = ${category}` : db``}
        ${status === "overdue" ? db`AND r.status = 'open' AND r.due_date < (NOW() AT TIME ZONE 'America/Sao_Paulo')::date` : db``}
        ${status === "open" ? db`AND r.status = 'open' AND r.due_date >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date` : db``}
        ${status === "paid" ? db`AND r.status = 'paid'` : db``}
        ${status === "cancelled" ? db`AND r.status = 'cancelled'` : db``}
        ${from ? db`AND r.due_date >= ${from}` : db``}
        ${to ? db`AND r.due_date <= ${to}` : db``}
      ORDER BY ${descending ? db`r.due_date DESC` : db`r.due_date ASC`}, r.created_at ASC, r.id
      LIMIT ${page === null ? 500 : 51} OFFSET ${page === null ? 0 : (page - 1) * 50}
    `
    res.json(rows.map((row) => ({ ...mapReceivable(row), clientName: row.client_name, serviceName: row.service_name })))
  } catch (error) {
    if (error instanceof FinanceInputError) return res.status(error.status).json({ error: error.message })
    console.error("[finance] GET /receivables", error)
    res.status(500).json({ error: "Erro ao carregar cobranças" })
  }
})

router.patch("/receivables/:receivableId", async (req, res) => {
  const orgId = req.organizationId!
  try {
    const status = req.body?.status
    const paidAt = paymentDate(status, req.body?.paidAt)
    const id = financeId(req.params.receivableId)
    const [row] = await db`
      WITH updated AS (
        UPDATE receivables SET status = ${status}, paid_at = ${paidAt}, updated_at = NOW()
        WHERE id = ${id} AND organization_id = ${orgId} AND status <> 'cancelled'
        RETURNING *
      )
      SELECT r.*, cl.name AS client_name, COALESCE(cc.service_name, r.description) AS service_name
      FROM updated r
      LEFT JOIN clients cl ON cl.id = r.client_id AND cl.organization_id = ${orgId}
      LEFT JOIN client_contracts cc ON cc.id = r.contract_id AND cc.organization_id = ${orgId}
    `
    if (!row) return res.status(404).json({ error: "Cobrança não encontrada" })
    res.json({ ...mapReceivable(row), clientName: row.client_name, serviceName: row.service_name })
  } catch (error) {
    if (error instanceof FinanceInputError) return res.status(error.status).json({ error: error.message })
    console.error("[finance] PATCH /receivables/:id", error)
    res.status(500).json({ error: "Erro ao atualizar cobrança" })
  }
})

export default router
