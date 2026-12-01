import { setTimeout as wait } from 'node:timers/promises'
import { businessUrl, type Opportunity, type SearchInput } from './lead-intelligence'
import { date, InputError } from './personal'

export const budgets = {
  overpass: { limit:100, intervalMs:2000, monthly:false },
  geoapify: { limit:160, intervalMs:250, monthly:false },
  exa: { limit:240, intervalMs:500, monthly:true },
}
export type ResearchProvider = keyof typeof budgets
export type ResearchContext = {
  signal:AbortSignal
  reserve:(provider:ResearchProvider,step:string)=>Promise<void>
  fetcher?:typeof fetch
  now?:Date
}

type JsonObject = Record<string,unknown>
const object = (input:unknown):JsonObject => input && typeof input==='object' && !Array.isArray(input) ? input as JsonObject : {}
const rows = (input:unknown) => Array.isArray(input) ? input.map(object) : []
const clean = (input:unknown, limit=200) => typeof input==='string' ? input.trim().replace(/\s+/g,' ').slice(0,limit) : ''
const fold = (input:unknown) => clean(input,2000).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const words = (input:string) => fold(input).split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>2)
const publicLink = (input:unknown) => { try {return businessUrl(input,true)}catch{return null} }
const domain = (url:string) => new URL(url).hostname.replace(/^www\./,'')
const states = 'AC:Acre|AL:Alagoas|AP:Amapá|AM:Amazonas|BA:Bahia|CE:Ceará|DF:Distrito Federal|ES:Espírito Santo|GO:Goiás|MA:Maranhão|MT:Mato Grosso|MS:Mato Grosso do Sul|MG:Minas Gerais|PA:Pará|PB:Paraíba|PR:Paraná|PE:Pernambuco|PI:Piauí|RJ:Rio de Janeiro|RN:Rio Grande do Norte|RS:Rio Grande do Sul|RO:Rondônia|RR:Roraima|SC:Santa Catarina|SP:São Paulo|SE:Sergipe|TO:Tocantins'
const stateNames = Object.fromEntries(states.split('|').map(state=>state.split(':')))
const categories: [RegExp,string][] = [
  [/dentist|odontolog/,'healthcare.dentist'],[/restaurante|restauran/,'catering.restaurant'],
  [/oficina|reparacao automotiva/,'service.vehicle.repair'],[/padaria|panificador/,'commercial.bakery'],
  [/cafeteria|^cafe$/,'catering.cafe'],[/farmacia|drogaria/,'healthcare.pharmacy'],
  [/hotel|pousada/,'accommodation'],[/supermercado/,'commercial.supermarket'],
  [/imobiliaria/,'office.real_estate'],[/barbearia|salao de beleza/,'service.beauty'],
]

async function request(ctx:ResearchContext, provider:ResearchProvider, step:string, url:URL, init:RequestInit={}) {
  ctx.signal.throwIfAborted()
  await ctx.reserve(provider,step)
  const signal=AbortSignal.any([ctx.signal,AbortSignal.timeout(6500)])
  try {
    const response=await (ctx.fetcher??fetch)(url,{...init,signal,redirect:'error',cache:'no-store'})
    if(!response.ok){
      await response.body?.cancel().catch(()=>{})
      if(response.status===401 || response.status===403) throw new InputError('A credencial da fonte externa foi recusada.',503)
      if(response.status===402 || response.status===429) throw new InputError('A fonte recusou a consulta por limite ou franquia.',429)
      throw new InputError('A fonte externa não completou a consulta.',503)
    }
    const reader=response.body?.getReader()
    if(!reader) throw new InputError('Resposta ausente na fonte externa.',503)
    const decoder=new TextDecoder()
    let total=0,body=''
    try {
      for(;;){
        const chunk=await reader.read()
        if(chunk.done)break
        total+=chunk.value.byteLength
        if(total>1_000_000)throw new InputError('Resposta excedeu o limite da pesquisa.',503)
        body+=decoder.decode(chunk.value,{stream:true})
      }
    } finally {await reader.cancel().catch(()=>{});reader.releaseLock()}
    return object(JSON.parse(body+decoder.decode()))
  } catch(error) {
    ctx.signal.throwIfAborted()
    if(error instanceof InputError)throw error
    throw new InputError(signal.aborted?'A fonte externa não respondeu no prazo.':'Resposta inválida ou fonte externa indisponível.',503)
  }
}

function geoUrl(path:string, key:string, params:Record<string,string>) {
  const url=new URL(path,'https://api.geoapify.com/')
  url.search=new URLSearchParams({...params,apiKey:key}).toString()
  return url
}

function inState(row:JsonObject,state:string){
  return !state || clean(row.state_code).toUpperCase().replace(/^BR-/,'')===state || fold(row.state)===fold(stateNames[state])
}

function osmLink(raw:JsonObject, props:JsonObject) {
  const type = new Map([['n','node'],['w','way'],['r','relation'],['node','node'],['way','way'],['relation','relation']]).get(clean(raw.osm_type))
  const id = String(raw.osm_id??'')
  if(type && /^[1-9]\d{0,17}$/.test(id))return 'https://www.openstreetmap.org/'+type+'/'+id
  const {lat,lon} = props
  if(typeof lat==='number' && Number.isFinite(lat) && Math.abs(lat)<=90 && typeof lon==='number' && Number.isFinite(lon) && Math.abs(lon)<=180) {
    return 'https://www.openstreetmap.org/?mlat='+lat+'&mlon='+lon+'#map=18/'+lat+'/'+lon
  }
  return null
}

export async function collectPlaces(criteria:SearchInput,key:string,ctx:ResearchContext) {
  const {city,state,region,niche,limit,onlyContact,newOnly}=criteria
  if(!city && !region || state && !stateNames[state]) throw new InputError('Informe uma cidade ou região brasileira e confira a UF.',422)
  const location=[region,city,stateNames[state]].filter(Boolean).join(', ')
  const geocode=await request(ctx,'geoapify','boundary',geoUrl('/v1/geocode/search',key,{
    text:location,filter:'countrycode:br',lang:'pt',format:'json',limit:'8',...(region?{}:{type:'city'}),
  }))
  const boundary=rows(geocode.results).find(row=>{
    if(row.country_code!=='br' || !inState(row,state))return false
    if(region)return [row.name,row.district,row.suburb,row.county,row.city,row.state].some(name=>fold(name)===fold(region)) &&
      ['district','suburb','city','county','state'].includes(clean(row.result_type)) &&
      (!city || [row.city,row.name].some(name=>fold(name)===fold(city)))
    return row.result_type==='city' && fold(row.city??row.name)===fold(city)
  })
  const placeId=clean(boundary?.place_id)
  if(!/^[a-zA-Z0-9_-]{4,160}$/.test(placeId))throw new InputError('A fonte não confirmou a divisa da localidade informada.',422)
  const category=categories.find(([pattern])=>pattern.test(fold(niche)))?.[1]
  const token= /solar|fotovolta/.test(fold(niche)) ? 'solar' : words(niche).slice(0,5).join(' ')
  const params={filter:'place:'+placeId,lang:'pt',limit:String(limit),categories:category??'commercial,office,service,production',...(!category?{name:token}:{})}
  if(!category&&!token)throw new InputError('Informe o nome ou o segmento comercial.',422)
  await wait(budgets.geoapify.intervalMs,undefined,{signal:ctx.signal})
  const places=await request(ctx,'geoapify','places',geoUrl('/v2/places',key,params))
  if(!Array.isArray(places.features))throw new InputError('A fonte não retornou a lista de estabelecimentos.',503)
  const checkedAt=(ctx.now??new Date()).toISOString()
  const found=new Map<string,Opportunity>()
  for(const row of rows(places.features).slice(0,limit)){
    const props=object(row.properties),datasource=object(props.datasource),raw=object(datasource.raw)
    const name=clean(props.name,160),sourceKey=clean(props.place_id),sourceUrl=osmLink(raw,props)
    if(!name || !sourceKey || !sourceUrl || datasource.sourcename!=='openstreetmap' || props.country_code!=='br' || !inState(props,state))continue
    const website=publicLink(props.website??raw.website??raw['contact:website'])
    const digits=clean(object(props.contact).phone??raw['contact:phone']??raw.phone,40).replace(/\D/g,'')
    const phone=/^\d{8,15}$/.test(digits)?digits:null
    if(onlyContact&&!website&&!phone)continue
    const address=clean(props.formatted)
    const sourceIdentity=sourceUrl.includes('openstreetmap.org/?')?sourceKey:sourceUrl
    found.set(sourceIdentity,{name,address,website,phone,source:'Geoapify',sourceKey,sourceUrl,checkedAt,evidence:[{
      kind:'identity',url:sourceUrl,fact:'Estabelecimento e localização registrados na fonte cartográfica.',publishedOn:null,
    }]})
  }
  return {items:[...found.values()],partial:(onlyContact||newOnly||found.size<places.features.length)&&places.features.length>=limit}
}

const topics = [
  {terms:/\b(?:site|website|institucional|landing page|pagina|paginas|portal)\b/,label:'site institucional, página ou portal'},
  {terms:/\b(?:automacao|agendamento|agenda|integracao|api|processo manual)\b/,label:'automação, agendamento ou integração'},
  {terms:/\b(?:crm|erp|funil|pipeline|controle comercial)\b/,label:'CRM, ERP ou controle comercial'},
  {terms:/\b(?:e-commerce|ecommerce|loja virtual|catalogo|checkout)\b/,label:'e-commerce, loja virtual ou catálogo'},
]
const signals = [
  {kind:'request',pattern:/\b(?:procuramos|buscamos|solicitamos|precisamos|contratacao de fornecedor|solicitacao de propostas)\b/,label:'uma solicitação pública'},
  {kind:'change',pattern:/\b(?:inauguramos|inauguracao|abrimos nova unidade|nova filial|expansao da empresa|lancamos)\b/,label:'um anúncio comercial'},
  {kind:'workaround',pattern:/\b(?:controlamos manualmente|recebemos manualmente|usamos planilhas|processo manual)\b/,label:'um processo manual'},
] as const

export function sourceSignal(content:string,url:string,service:string,published:unknown,now:Date): Opportunity['evidence'][number]|null {
  let publishedOn:string
  try{publishedOn=date(clean(published).slice(0,10))}catch{return null}
  const age=now.valueOf()-Date.parse(publishedOn+'T00:00:00Z')
  const topic=topics.find(item=>item.terms.test(fold(service)))
  if(age<0 || age>180*86_400_000 || !topic)return null
  const clauses=content.replace(/[\r\n]+/g,'. ').split(/[.!?]+/).filter(line=>line.length<520).map(fold)
  for(const clause of clauses){
    const observed=clause.match(topic.terms)?.[0]
    if(!observed || /\b(?:nao|oferecemos|vendemos|nossos clientes)\b/.test(clause))continue
    const match=signals.find(signal=>signal.pattern.test(clause))
    if(!match)continue
    const objectName=/\bsite institucional\b/.test(clause)?'site institucional':observed
    return {kind:match.kind,url,fact:'A fonte oficial registra '+match.label+' que menciona '+objectName+'.',publishedOn}
  }
  return null
}

function officialDomain(host:string) {
  return !/(?:^|\.)(?:facebook\.com|instagram\.com|linkedin\.com|wa\.me|google\.com|linktr\.ee|wixsite\.com|exa\.ai|blogspot\.com)$/.test(host)
}

export async function collectSignals(leads:Opportunity[],service:string,key:string,ctx:ResearchContext,city='') {
  const eligible=leads.flatMap(row=>row.website?[domain(row.website)]:[]).filter(officialDomain)
  const includeDomains=[...new Set(eligible)].slice(0,8)
  const missingSite=leads.filter(lead=>!lead.website).slice(0,5)
  const discover=!includeDomains.length && Boolean(city) && missingSite.length>0
  if(!includeDomains.length&&!discover)return leads
  // The brief includes only public business identifiers. User preferences and CRM data stay in Abelha.
  const topic=topics.find(item=>item.terms.test(fold(service)))
  const query='Comunicados oficiais: solicitação de fornecedor, processo manual, lançamento ou nova unidade. Assunto: '+(topic?.label??'necessidades operacionais públicas')+'.'
    +(discover?' Empresas em '+city+': '+missingSite.map(item=>item.name).join(', '):'')
  const post=(path:string,step:string,body:JsonObject)=>request(ctx,'exa',step,new URL(path,'https://api.exa.ai/'),{
    method:'POST',headers:{'Content-Type':'application/json','x-api-key':key},body:JSON.stringify(body),
  })
  const search=await post('/search','search',{query,type:'lite',numResults:8,...(discover?{}:{includeDomains})})
  if(!Array.isArray(search.results))throw new InputError('A pesquisa de evidências não retornou uma lista.',503)
  const urls=[...new Set(rows(search.results).flatMap(result=>{
    const url=publicLink(result.url)
    return url && (discover?officialDomain(domain(url)):includeDomains.includes(domain(url))) ? [url] : []
  }))].slice(0,6)
  if(!urls.length)return leads
  await wait(budgets.exa.intervalMs,undefined,{signal:ctx.signal})
  const pages=await post('/contents','contents',{urls,text:{maxCharacters:5000},maxAgeHours:24})
  if(!Array.isArray(pages.results))throw new InputError('A fonte não retornou os documentos para verificação.',503)
  const byDomain=new Map<string,Opportunity['evidence']>()
  const byCompany=new Map<string,Opportunity['evidence']>()
  const now=ctx.now??new Date()
  for(const row of rows(pages.results)){
    const url=publicLink(row.url)
    if(!url || !urls.includes(url) || typeof row.text!=='string' || !row.text.trim())continue
    const host=domain(url)
    const facts=byDomain.get(host)??[]
    const evidence=sourceSignal(row.text.slice(0,5000),url,service,row.publishedDate,now)
    if(discover) {
      const page=fold(row.text.slice(0,2000))
      const matching=missingSite.filter(lead=>fold(lead.name).length>=8&&page.includes(fold(lead.name))&&page.includes(fold(city)))
      const title=fold(row.title)
      if(matching.length===1&&title.includes(fold(matching[0].name))) {
        const id=matching[0].sourceKey
        byCompany.set(id,[...(byCompany.get(id)??[]),{
          kind:'identity',url,fact:'A página menciona a empresa e a localidade. O vínculo com o site oficial requer revisão.',publishedOn:null,
        }])
      }
    } else if(evidence)facts.push(evidence)
    byDomain.set(host,facts)
  }
  return leads.map(lead=>{
    const facts=lead.website?byDomain.get(domain(lead.website)):byCompany.get(lead.sourceKey)
    return facts?.length ? {...lead,evidence:[...facts,...lead.evidence]} : lead
  })
}
