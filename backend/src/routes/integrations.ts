import { Router, type RequestHandler } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { db } from '../db'
import { postgresDatabase, type Database } from '../services/platform-db'
import { endpoint, scope, type Scope } from './personal'
import { InputError, uuid, text, hash, integer } from '../services/personal'
import { automationTick } from '../services/personal-automation'
import { searchLeads } from '../services/leads'
import { stagePublicLead } from '../services/lead-candidates'
export function secretMatches(actual:string,expected:string) {
  const actualBytes=Buffer.from(actual),expectedBytes=Buffer.from(expected)
  return expected.length>=32&&actualBytes.length===expectedBytes.length&&timingSafeEqual(actualBytes,expectedBytes)
}
type IntegrationAccount = Scope & { role: string }

async function integrationOwner(sql:Database):Promise<IntegrationAccount> {
  const org=process.env.ABELHA_INTEGRATION_ORGANIZATION_ID,user=process.env.ABELHA_INTEGRATION_USER_ID
  if(!org||!user)throw new InputError('Integração sem conta configurada.',503)
  uuid(org);uuid(user)
  const [account] = await sql.query<{role: string}>(`SELECT u.account_role AS role FROM users u
    JOIN organizations o ON o.id=u.organization_id WHERE u.organization_id=$1 AND u.id=$2
    AND u.account_disabled_at IS NULL AND u.platform_suspended_at IS NULL AND o.platform_suspended_at IS NULL`,[org,user])
  if (!account) throw new InputError('Conta da integração indisponível.',403)
  return {org,user,role:account.role}
}

export function createIntegrationsRouter(sql:Database=postgresDatabase(db)) {
  const router=Router()
  const authorize:RequestHandler=(req,res,next)=>{void (async()=>{
    if(!process.env.ABELHA_INTEGRATION_TOKEN)throw new InputError('Integração não configurada.',503)
    if(!secretMatches((req.get('Authorization')||'').replace(/^Bearer /,''),process.env.ABELHA_INTEGRATION_TOKEN))throw new InputError('Token de integração inválido.',401)
    res.locals.personal=await integrationOwner(sql);next()
  })().catch(error=>res.status(error instanceof InputError?error.status:503).json({error:error instanceof InputError?error.message:'Integração indisponível.'}))}
  router.post('/leads/search',authorize,endpoint(async(req,res)=>{res.json(await searchLeads(scope(res).org,text(req.body.niche,80),text(req.body.city,100),integer(req.body.limit,1,50)))}))
  router.post('/leads/stage',authorize,endpoint(async(req,res)=>{
    const {candidate,reused}=await stagePublicLead(sql,scope(res).org,req.body)
    res.status(201).json({id:candidate.id,reused,review_required:!candidate.client_id&&!candidate.reviewed_at})
  }))
  router.post('/tick',authorize,endpoint(async(_req,res)=>{res.json(await automationTick(sql,scope(res)))}))
  router.post('/leads/capture',authorize,endpoint(async(req,res)=>{
    const {org}=scope(res);const b=req.body;const key=text(b.event_id,160)
    if(!['email','form'].includes(b.source))throw new InputError('Fonte de captura inválida.')
    const data={name:text(b.name),phone:text(b.phone||'',100,true),email:text(b.email||'',255,true),summary:text(b.summary,10000),classification:text(b.classification||'Revisar',160),classified_by:'external-unverified',evidence_reference:text(b.evidence_reference,500)}
    const [row]=await sql.query('INSERT INTO crm_lead_candidates(organization_id,source,source_key,data) VALUES($1,$2,$3,$4::text::jsonb) ON CONFLICT(organization_id,source,source_key) DO NOTHING RETURNING id',[org,b.source,key,JSON.stringify(data)])
    const [existing]=await sql.query('SELECT id,data FROM crm_lead_candidates WHERE organization_id=$1 AND source=$2 AND source_key=$3',[org,b.source,key])
    if(!row&&hash(JSON.stringify(existing.data))!==hash(JSON.stringify(data))) {const same=Object.keys(data).every(k=>existing.data[k]===data[k as keyof typeof data]);if(!same)throw new InputError('Evento já recebido com outro conteúdo.',409)}
    res.status(201).json({id:row?.id||existing.id,review_required:true,reused:!row})
  }))
  return router
}
