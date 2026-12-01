import type { Database } from './platform-db'
import { InputError, text, publicUrl } from './personal'

export function publicLeadInput(lead:any) {
  const key=text(lead.source_key,160)
  if(!/^(node|way|relation)\/\d+$/.test(key))throw new InputError('Referência OpenStreetMap inválida.')
  const name=text(lead.name),niche=text(lead.niche,160)
  return {key,data:{name,niche,address:text(lead.address||'',2000,true),phone:text(lead.phone||'',100,true),website:publicUrl(lead.website,true),source_url:'https://www.openstreetmap.org/'+key,queried_at:text(lead.queried_at,100),summary:name+' · '+niche,classification:niche,evidence_reference:'https://www.openstreetmap.org/'+key}}
}
export async function stagePublicLead(sql:Database,org:string,lead:any) {
  const {key,data}=publicLeadInput(lead)
  const [created]=await sql.query("INSERT INTO crm_lead_candidates(organization_id,source,source_key,data) VALUES($1,'OpenStreetMap',$2,$3::text::jsonb) ON CONFLICT(organization_id,source,source_key) DO NOTHING RETURNING id",[org,key,JSON.stringify(data)])
  const [candidate]=await sql.query("SELECT * FROM crm_lead_candidates WHERE organization_id=$1 AND source='OpenStreetMap' AND source_key=$2",[org,key])
  return {candidate,reused:!created}
}

export async function importCandidate(tx:Database,org:string,candidate:any) {
  if(candidate.client_id)return {client_id:candidate.client_id,reused:true}
  const name=text(candidate.data.name);const phone=typeof candidate.data.phone==='string'?candidate.data.phone.replace(/\D/g,''):''
  await tx.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[org])
  const email=typeof candidate.data.email==='string'?candidate.data.email.trim().toLowerCase():''
  const [existing]=await tx.query("SELECT id FROM clients WHERE organization_id=$1 AND (($2<>'' AND regexp_replace(COALESCE(whatsapp,''),'[^0-9]','','g')=$2) OR ($3<>'' AND lower(trim(email))=$3)) ORDER BY id LIMIT 1",[org,phone,email])
  const source=candidate.data.original_source||candidate.source
  const attribution=source==='Geoapify'?'\nPowered by Geoapify (https://www.geoapify.com/) · © contribuidores do OpenStreetMap (https://www.openstreetmap.org/copyright)':''
  const client=existing||(await tx.query('INSERT INTO clients(organization_id,name,whatsapp,email,notes) VALUES($1,$2,$3,$4,$5) RETURNING id',[org,name,phone||null,email||null,'Origem: '+source+'\n'+(candidate.data.source_url||'Captura revisada')+attribution]))[0]
  await tx.query('UPDATE crm_lead_candidates SET client_id=$3,reviewed_at=now() WHERE organization_id=$1 AND id=$2',[org,candidate.id,client.id])
  return {client_id:client.id,reused:Boolean(existing)}
}
