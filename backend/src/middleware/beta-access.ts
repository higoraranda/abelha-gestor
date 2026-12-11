import type { RequestHandler } from 'express'
import { db } from '../db'
import { authMiddleware, requireOwner } from './auth'
import { postgresDatabase, type Database } from '../services/platform-db'
import { resolveSaasAccess } from '../services/saas'

type Rule = [methods: string[], route: RegExp, ...features: string[]]
const id = '[0-9a-fA-F-]{36}'
const read = ['GET','HEAD']
const dashboard = ['beta.dashboard','crm.basic','beta.agenda','beta.finance','commercial.contracts']
const commercial = ['commercial.proposals','commercial.contracts']
const rules: Record<string, Rule[]> = {
  clients: [
    [['GET','HEAD','POST'], /^\/$/, 'crm.basic','commercial.contracts','beta.finance'],
    [['GET','HEAD','PATCH','DELETE'], new RegExp(`^/${id}$`), 'crm.basic','commercial.contracts','beta.finance'],
    [['POST'], new RegExp(`^/${id}/contracts$`), 'crm.basic','commercial.contracts'],
  ],
  contracts: [
    [['PATCH'], new RegExp(`^/${id}$`), 'crm.basic','commercial.contracts'],
  ],
  finance: [
    [read, /^\/(?:summary|clients|expenses|receivables|income-clients|recurrences)$/, 'beta.finance'],
    [read, new RegExp(`^/clients/${id}$`), 'beta.finance'],
    [['POST'], /^\/(?:expenses|income|recurrences)$/, 'beta.finance'],
    [['PATCH'], new RegExp(`^/(?:expenses|receivables|income|recurrences)/${id}$`), 'beta.finance'],
    [['DELETE'], new RegExp(`^/income/${id}$`), 'beta.finance'],
  ],
  catalog: [
    [['GET','HEAD','POST'], /^\/$/, 'crm.basic','commercial.contracts'],
    [['PATCH'], new RegExp(`^/${id}$`), 'crm.basic','commercial.contracts'],
  ],
  agenda: [
    [['GET','HEAD','POST'], /^\/$/, 'beta.agenda'],
    [['PATCH','DELETE'], new RegExp(`^/${id}$`), 'beta.agenda'],
  ],
  crm: [
    [read, /^\/overview$/, ...dashboard],
    [read, /^\/contracts$/, 'crm.basic','commercial.contracts'],
    [['GET','HEAD','POST'], /^\/tasks$/, 'tasks.basic','commercial.contracts'],
    [['PATCH','DELETE'], new RegExp(`^/tasks/${id}$`), 'tasks.basic','commercial.contracts'],
    [read, new RegExp(`^/relationships/${id}$`), 'crm.basic','beta.agenda'],
    [['POST'], new RegExp(`^/relationships/${id}/notes$`), 'crm.basic'],
    [['POST'], new RegExp(`^/relationships/${id}/next-action$`), 'crm.basic','beta.agenda'],
    [['GET','HEAD','PATCH'], /^\/notifications$/, ...dashboard,'tasks.basic','commercial.contracts'],
    [read, /^\/search$/, 'crm.basic','tasks.basic','commercial.contracts','beta.finance','beta.agenda'],
    [read, /^\/export$/, 'crm.basic','tasks.basic','commercial.contracts','beta.finance','beta.agenda'],
    [['GET','HEAD','POST'], /^\/opportunities$/, 'beta.pipeline','crm.basic'],
    [['PATCH'], new RegExp(`^/opportunities/${id}$`), 'beta.pipeline','crm.basic'],
    [['POST'], new RegExp(`^/opportunities/${id}/convert$`), 'beta.pipeline','crm.basic','commercial.contracts'],
  ],
  personal: [
    [read, /^\/finance(?:\/reminder)?$/, 'beta.personal_finance'],
    [['POST'], /^\/finance\/(?:cycles|entries|plans)$/, 'beta.personal_finance'],
    [['GET','HEAD','POST'], /^\/subscriptions$/, 'beta.subscriptions'],
    [['PATCH'], new RegExp(`^/subscriptions/${id}$`), 'beta.subscriptions'],
    [['POST'], new RegExp(`^/subscriptions/${id}/payments$`), 'beta.subscriptions'],
    [['GET','HEAD','POST'], /^\/projects$/, 'projects.basic'],
    [['GET','HEAD','PATCH','DELETE'], new RegExp(`^/projects/${id}$`), 'projects.basic'],
    [['POST'], new RegExp(`^/projects/${id}/(?:milestones|decisions|milestones/${id}/complete)$`), 'projects.basic'],
    [['GET','HEAD','PATCH'], /^\/preferences$/, 'beta.personal_finance'],
    [read, /^\/notifications$/],
    [['PATCH'], new RegExp(`^/notifications/${id}$`)],
  ],
  calculator: [
    [['GET','HEAD','POST'], /^\/$/, 'commercial.calculator'],
    [['PATCH'], new RegExp(`^/${id}$`), 'commercial.calculator'],
    [['POST'], /^\/preview$/, 'commercial.calculator'],
  ],
  commercial: [
    [read, /^\/access$/, ...commercial],
    [read, /^\/proposals$/, ...commercial],
    [['POST'], /^\/proposals$/, ...commercial,'commercial.calculator','crm.basic'],
    [['GET','HEAD','PATCH','DELETE'], new RegExp(`^/proposals/${id}$`), ...commercial],
    [['POST'], new RegExp(`^/proposals/${id}/(?:publish|archive)$`), ...commercial],
    [read, new RegExp(`^/proposals/${id}/versions/${id}(?:/link)?$`), ...commercial],
    [['POST'], new RegExp(`^/proposals/${id}/versions/${id}/(?:sent|revoke)$`), ...commercial],
    [['PATCH'], new RegExp(`^/proposals/${id}/contract$`), ...commercial],
    [['POST'], new RegExp(`^/proposals/${id}/contract/publish$`), ...commercial],
    [['POST'], new RegExp(`^/proposals/${id}/contract/formalize$`), ...commercial,'commercial.project_conversion'],
    [read, new RegExp(`^/proposals/${id}/contract/evidence$`), ...commercial],
    [read, /^\/projects$/, ...commercial,'commercial.project_conversion'],
    [read, new RegExp(`^/projects/${id}$`), ...commercial,'commercial.project_conversion'],
  ],
}

export const betaOnlyPath = (area: string, method: string, path: string) =>
  rules[area]?.find(([methods, route]) => methods.includes(method) && route.test(path))?.slice(2) as string[] | undefined

export function betaRouteAccess(area: string, database: Database = postgresDatabase(db)): RequestHandler {
  return (req,res,next) => {
    if (!req.user?.betaTester) return next()
    const features = betaOnlyPath(area,req.method,req.path)
    if (!features) { res.status(403).json({error:'Recurso não disponível nesta conta.'}); return }
    void resolveSaasAccess(database,req.user).then(access=>{
      if (access.betaTester && features.length && features.every(key=>access.features[key]?.allowed)) {
        res.locals.betaPipeline=access.features['beta.pipeline']?.allowed===true
        return next()
      }
      if (access.betaTester && area==='personal' && !features.length) {
        const finance=access.features['beta.personal_finance']?.allowed===true
        const subscriptions=access.features['beta.subscriptions']?.allowed===true
        if (finance||subscriptions) {
          res.locals.betaNoticePermissions=[finance,subscriptions]
          return next()
        }
      }
      res.status(403).json({error:'Recurso não disponível nesta conta.'})
    }).catch(()=>{res.status(503).json({error:'Não foi possível confirmar o acesso a este recurso.'})})
  }
}

export function ownerOrBeta(area: string, database?: Database): RequestHandler {
  const beta = betaRouteAccess(area,database)
  return (req,res,next)=>authMiddleware(req,res,err=>err ? next(err) :
    req.user?.betaTester ? beta(req,res,next) : requireOwner(req,res,next))
}
