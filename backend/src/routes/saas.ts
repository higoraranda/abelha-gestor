import { Router, type RequestHandler } from 'express'
import { db } from '../db'
import { authMiddleware } from '../middleware/auth'
import { commercialSettings } from '../services/commercial-store'
import { InputError } from '../services/personal'
import { postgresDatabase, type Database } from '../services/platform-db'
import { resolveSaasAccess } from '../services/saas'
import { endpoint } from './personal'

export function createSaasRouter(database: Database = postgresDatabase(db), authenticate: RequestHandler = authMiddleware) {
  const router = Router()
  const settings = commercialSettings()
  router.get('/access', authenticate, endpoint(async (req,res) => {
    if (!req.user) throw new InputError('Não autorizado.',401)
    const actor = req.user
    const access = await resolveSaasAccess(database,actor,settings.organizationIds)
    const [history] = actor.role === 'owner' ? await database.query(`
      SELECT EXISTS(SELECT 1 FROM quote_proposals WHERE organization_id=$1 AND user_id=$2 AND commercial IS NOT NULL AND to_jsonb(quote_proposals)->>'deleted_at' IS NULL) AS exists
    `,[actor.organizationId,actor.userId]) : []
    res.set('Cache-Control','no-store').json({...access,commercialHistory:history?.exists === true})
  }))
  return router
}
