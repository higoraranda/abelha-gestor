import { Router, type RequestHandler } from 'express'
import { db } from '../db'
import { ownerAuthMiddleware } from '../middleware/auth'
import { tenantMiddleware } from '../middleware/tenant'
import { endpoint, mutationGuard } from './personal'
import { postgresDatabase, type Database } from '../services/platform-db'
import { InputError, text, uuid, NICHES } from '../services/personal'
import { SERVICE_TEMPLATES } from '../services/leads'
import { importCandidate } from '../services/lead-candidates'
import { registerGrowth } from './growth'
import { registerLeadIntelligence } from './lead-intelligence'

export function createProspectingRouter(sql:Database=postgresDatabase(db),middleware:RequestHandler[]=[ownerAuthMiddleware,tenantMiddleware]) {
  const router=Router();router.use(...middleware,mutationGuard)
  registerLeadIntelligence(router,sql)
  registerGrowth(router,sql)
  router.get('/leads/niches',(_req,res)=>res.json(Object.entries(NICHES).map(([id,value])=>({id,label:value.label}))))
  router.post('/leads/search',(_req,res)=>res.status(410).json({error:'Atualize o aplicativo para usar o Busca Lead.'}))
  router.get('/leads/candidates',endpoint(async(req,res)=>{res.json(await sql.query('SELECT id,source,data,client_id,reviewed_at,created_at FROM crm_lead_candidates WHERE organization_id=$1 AND client_id IS NULL AND reviewed_at IS NULL ORDER BY created_at,id LIMIT 100',[req.organizationId!]))}))
  router.post('/leads/import',(_req,res)=>res.status(410).json({error:'Atualize o aplicativo para importar resultados salvos pelo Busca Lead.'}))
  router.post('/leads/candidates/:id/approve',endpoint(async(req,res)=>{
    const org=req.organizationId!;const row=await sql.transaction(async tx=>{const [candidate]=await tx.query('SELECT * FROM crm_lead_candidates WHERE organization_id=$1 AND id=$2 FOR UPDATE',[org,uuid(req.params.id)]);if(!candidate)throw new InputError('Lead não encontrado.',404);return importCandidate(tx,org,candidate)});res.json(row)
  }))
  router.get('/templates',(_req,res)=>res.json(SERVICE_TEMPLATES))
  router.get('/drafts',endpoint(async(req,res)=>{res.json(await sql.query('SELECT d.*,c.name AS client_name FROM crm_service_drafts d JOIN clients c ON c.organization_id=d.organization_id AND c.id=d.client_id WHERE d.organization_id=$1 ORDER BY d.created_at DESC LIMIT 100',[req.organizationId!]))}))
  router.post('/drafts',endpoint(async(req,res)=>{
    const org=req.organizationId!;const b=req.body;const template=SERVICE_TEMPLATES.find(t=>t.id===b.template_key);if(!template)throw new InputError('Template não encontrado.')
    const client=uuid(b.client_id);const key=text(b.idempotency_key,160)
    const [parent]=await sql.query('SELECT name FROM clients WHERE organization_id=$1 AND id=$2',[org,client]);if(!parent)throw new InputError('Cliente não encontrado.',404)
    const title=template.name+' — '+(parent.name||'Cliente')
    const proposal=`${title}\n\nObjetivo\n${template.description}\n\nEscopo inicial\n${template.deliverables.map(item=>'• '+item).join('\n')}\n\nPrazo estimado: ${template.days} dias, sujeito à revisão.\n\nValores, critérios de aceite e condições serão definidos na revisão. Este rascunho não é um contrato.`
    const [saved]=await sql.query('INSERT INTO crm_service_drafts(organization_id,client_id,idempotency_key,template_key,title,proposal,checklist) VALUES($1,$2,$3,$4,$5,$6,$7::text::jsonb) ON CONFLICT(organization_id,idempotency_key) DO NOTHING RETURNING *',[org,client,key,template.id,title,proposal,JSON.stringify(template.deliverables.map(title=>({title,completed:false})))])
    const row=saved||(await sql.query('SELECT * FROM crm_service_drafts WHERE organization_id=$1 AND idempotency_key=$2',[org,key]))[0]
    if(row.client_id!==client||row.template_key!==template.id)throw new InputError('Esta operação já foi usada para outro projeto.',409)
    res.status(201).json(row)
  }))
  router.patch('/drafts/:id',endpoint(async(req,res)=>{
    const org=req.organizationId!;const b=req.body
    if(!Array.isArray(b.checklist)||b.checklist.length>100||b.checklist.some((item:any)=>typeof item.completed!=='boolean'))throw new InputError('Checklist inválido.')
    const checklist=b.checklist.map((item:any)=>({title:text(item.title),completed:item.completed}))
    const [row]=await sql.query('UPDATE crm_service_drafts SET title=$3,proposal=$4,checklist=$5::text::jsonb,confirmed_at=CASE WHEN $6 THEN COALESCE(confirmed_at,now()) ELSE confirmed_at END WHERE organization_id=$1 AND id=$2 RETURNING *',[org,uuid(req.params.id),text(b.title),text(b.proposal,30000),JSON.stringify(checklist),b.confirmed===true]);if(!row)throw new InputError('Rascunho não encontrado.',404);res.json(row)
  }))
  return router
}
