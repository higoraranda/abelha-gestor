import { Router } from "express"
import { getSession } from "@auth/express"
import { authConfig } from "../auth.config"
import { ownerAuthMiddleware } from "../middleware/auth"
import { tenantMiddleware } from "../middleware/tenant"
import { addClient, removeClient } from "../services/sseManager"

const router = Router()

// GET /api/events — stream SSE por organização
router.get("/", ownerAuthMiddleware, tenantMiddleware, (req, res) => {
  const orgId = req.organizationId!

  res.setHeader("Content-Type", "text/event-stream")
  res.setHeader("Cache-Control", "no-cache")
  res.setHeader("Connection", "keep-alive")
  res.flushHeaders()

  res.write("event: connected\ndata: {}\n\n")

  const authorize = async () => {
    const session = await getSession(req, authConfig)
    return Boolean(session?.user?.id && session.user.id === req.user?.userId)
  }
  addClient(orgId, res, authorize)

  // Ping a cada 30s para manter a conexão viva
  const keepAlive = setInterval(() => {
    void authorize().then(allowed => allowed ? res.write(": ping\n\n") : res.end()).catch(() => res.end())
  }, 30_000)

  req.on("close", () => {
    clearInterval(keepAlive)
    removeClient(orgId, res)
  })
})

export default router
