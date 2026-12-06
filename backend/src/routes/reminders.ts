import { Router } from "express"
import { ownerOrBeta } from "../middleware/beta-access"
import { tenantMiddleware } from "../middleware/tenant"
import { mutationGuard } from '../middleware/mutation-guard'
import { db } from "../db/index"
import { growthAgendaUser } from './growth'
import { postgresDatabase } from '../services/platform-db'
import { InputError, uuid } from '../services/personal'

const router = Router()
router.use(ownerOrBeta('agenda'), tenantMiddleware, mutationGuard)

async function checkBetaLink(organization: string, type: unknown, target: unknown) {
  if (type == null && target == null) return
  if (type !== 'client') throw new InputError('Escolha um cliente da sua carteira.',400)
  const [client] = await db`SELECT id FROM clients WHERE organization_id=${organization} AND id=${uuid(target)}`
  if (!client) throw new InputError('Cliente não encontrado nesta carteira.',404)
}

function mapReminder(r: Record<string, unknown>) {
  return {
    id:             r.id,
    organizationId: r.organization_id,
    title:          r.title,
    description:    r.description,
    dueAt:          r.due_at,
    completed:      r.completed,
    linkedType:     r.linked_type,
    linkedId:       r.linked_id,
    createdAt:      r.created_at,
  }
}

// GET /api/v1/reminders
router.get("/", async (req, res) => {
  const orgId      = req.organizationId!
  const linkedType = (req.query.linked_type as string) || ""
  const linkedId   = (req.query.linked_id   as string) || ""

  try {
    const growthUser = await growthAgendaUser(postgresDatabase(db),req.user)
    const rows = await db`
      SELECT id, organization_id, title, description, due_at, completed, linked_type, linked_id, created_at
      FROM reminders r
      WHERE organization_id = ${orgId}
        AND (linked_type IS DISTINCT FROM 'growth' OR to_jsonb(r)->>'growth_user_id' = ${growthUser})
        ${linkedType && linkedId
          ? db`AND linked_type = ${linkedType} AND linked_id = ${linkedId}`
          : db``}
      ORDER BY due_at ASC
    `
    res.json(rows.map(mapReminder))
  } catch (err) {
    console.error("[reminders] GET /", err)
    res.status(500).json({ error: "Erro interno" })
  }
})

// POST /api/v1/reminders
router.post("/", async (req, res) => {
  const orgId = req.organizationId!
  const { title, description, due_at, linked_type, linked_id } = req.body

  if (!title?.trim()) return res.status(400).json({ error: "title é obrigatório" })
  if (!due_at)        return res.status(400).json({ error: "due_at é obrigatório" })
  if (linked_type === 'growth') return res.status(400).json({ error: 'Crie o acompanhamento pela oportunidade do Growth.' })

  try {
    if (req.user?.betaTester) await checkBetaLink(orgId,linked_type,linked_id)
    const [r] = await db`
      INSERT INTO reminders (organization_id, title, description, due_at, linked_type, linked_id)
      VALUES (${orgId}, ${title.trim()}, ${description || null}, ${due_at}, ${linked_type || null}, ${linked_id || null})
      RETURNING id, organization_id, title, description, due_at, completed, linked_type, linked_id, created_at
    `
    res.status(201).json(mapReminder(r))
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({error:err.message})
    console.error("[reminders] POST /", err)
    res.status(500).json({ error: "Erro interno" })
  }
})

// PATCH /api/v1/reminders/:id
router.patch("/:id", async (req, res) => {
  const orgId = req.organizationId!
  const { id } = req.params

  try {
    const [existing] = await db`
      SELECT id,linked_type,linked_id FROM reminders WHERE id = ${id} AND organization_id = ${orgId} AND linked_type IS DISTINCT FROM 'growth'
    `
    if (!existing) return res.status(404).json({ error: "Lembrete não encontrado" })
    if (req.body.linked_type === 'growth') return res.status(400).json({ error: 'Vincule o acompanhamento pela oportunidade do Growth.' })

    const allowed = ["title", "description", "due_at", "completed", "linked_type", "linked_id"] as const
    const updates: Record<string, unknown> = {}
    for (const key of allowed) {
      if (key in req.body) updates[key] = req.body[key] ?? null
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "Nenhum campo para atualizar" })
    }
    if (req.user?.betaTester && (Object.hasOwn(updates,'linked_type') || Object.hasOwn(updates,'linked_id'))) {
      await checkBetaLink(orgId,Object.hasOwn(updates,'linked_type')?updates.linked_type:existing.linked_type,
        Object.hasOwn(updates,'linked_id')?updates.linked_id:existing.linked_id)
    }

    const [r] = await db`
      UPDATE reminders SET ${db(updates)}
      WHERE id = ${id} AND organization_id = ${orgId} AND linked_type IS DISTINCT FROM 'growth'
      RETURNING id, organization_id, title, description, due_at, completed, linked_type, linked_id, created_at
    `
    res.json(mapReminder(r))
  } catch (err) {
    if (err instanceof InputError) return res.status(err.status).json({error:err.message})
    console.error("[reminders] PATCH /:id", err)
    res.status(500).json({ error: "Erro interno" })
  }
})

// DELETE /api/v1/reminders/:id
router.delete("/:id", async (req, res) => {
  const orgId = req.organizationId!
  const { id } = req.params

  try {
    const [deleted] = await db`
      DELETE FROM reminders WHERE id = ${id} AND organization_id = ${orgId} AND linked_type IS DISTINCT FROM 'growth' RETURNING id
    `
    if (!deleted) return res.status(404).json({ error: "Lembrete não encontrado" })
    res.status(204).send()
  } catch (err) {
    console.error("[reminders] DELETE /:id", err)
    res.status(500).json({ error: "Erro interno" })
  }
})

export default router
