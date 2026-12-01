import { setTimeout as wait } from 'node:timers/promises'
import { businessUrl, commercialBrand as brand, commercialStreet as street, commercialUnit as unit, type Opportunity, type SearchInput } from './lead-intelligence'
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
  progress?:(detail:string)=>Promise<void>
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
  [/dentist|odontolog|ortodont/,'healthcare.dentist'],[/restaurante|restauran|churrascaria|cantina/,'catering.restaurant'],
  [/oficina|reparacao automotiva/,'service.vehicle.repair'],[/padaria|panificador/,'commercial.bakery'],
  [/cafeteria|^cafe$/,'catering.cafe'],[/farmacia|drogaria/,'healthcare.pharmacy'],
  [/hotel|pousada/,'accommodation'],[/supermercado/,'commercial.supermarket'],
  [/imobiliaria/,'office.real_estate'],[/barbearia|salao de beleza/,'service.beauty'],
]
const categoryFor = (niche:string) => categories.find(([pattern])=>pattern.test(fold(niche)))?.[1]
const privateOnly = (niche:string) => /\b(?:privad[oa]s?|particular(?:es)?)\b/.test(fold(niche))
const publicEntity = (value:unknown) => /\b(?:municipal|prefeitura|secretaria de saude|sus|public[oa]s?|unidade basica|centro de especialidades odontologicas)\b/.test(fold(value))

async function request(ctx:ResearchContext, provider:ResearchProvider, step:string, url:URL, init:RequestInit={}) {
  ctx.signal.throwIfAborted()
  await ctx.reserve(provider,step)
  ctx.signal.throwIfAborted()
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
  if(criteria.mode==='local'&&!privateOnly(niche))await ctx.progress?.('Localidade confirmada. Conferindo estabelecimentos no mapa…')
  const category=categoryFor(niche)
  if(!category)throw new InputError('A fonte cartográfica não possui uma categoria específica para este nicho.',422)
  const pageSize=Math.min(20,Math.max(10,limit*2))
  const params={filter:'place:'+placeId,lang:'pt',limit:String(pageSize),categories:category}
  const checkedAt=(ctx.now??new Date()).toISOString()
  const found=new Map<string,Opportunity>()
  let partial=false
  for(let page=0;page<2 && (found.size<limit||newOnly);page++){
    await wait(budgets.geoapify.intervalMs,undefined,{signal:ctx.signal})
    let places:JsonObject
    try {
      places=await request(ctx,'geoapify',page?'places_2':'places',geoUrl('/v2/places',key,{...params,offset:String(page*pageSize)}))
      if(!Array.isArray(places.features))throw new InputError('A fonte não retornou a lista de estabelecimentos.',503)
    } catch(error) {
      if(!found.size)throw error
      partial=true
      break
    }
    const entries=rows(places.features)
    partial=entries.length>=pageSize
    for(const row of entries){
    const props=object(row.properties),datasource=object(props.datasource),raw=object(datasource.raw)
    const name=clean(props.name,160),sourceKey=clean(props.place_id),sourceUrl=osmLink(raw,props)
    if(!name || !sourceKey || !sourceUrl || datasource.sourcename!=='openstreetmap' || props.country_code!=='br' || !inState(props,state))continue
    if(city && !region && props.city && fold(props.city)!==fold(city))continue
    if(privateOnly(niche) && [name,raw.operator,raw['operator:type'],raw.ownership].some(publicEntity))continue
    const website=publicLink(props.website??raw.website??raw['contact:website'])
    const digits=clean(object(props.contact).phone??raw['contact:phone']??raw.phone,40).replace(/\D/g,'')
    const phone=/^\d{8,15}$/.test(digits)?digits:null
    if(onlyContact&&!website&&!phone)continue
    const address=clean(props.formatted)
    const sourceIdentity=sourceUrl.includes('openstreetmap.org/?')?sourceKey:sourceUrl
    found.set(sourceIdentity,{name,address,website,phone,source:'Geoapify',sourceKey,sourceUrl,checkedAt,confidence:'mapped',evidence:[{
      kind:'identity',url:sourceUrl,fact:'Estabelecimento e localização registrados na fonte cartográfica.',publishedOn:null,
    }]})
    }
    if(!partial)break
  }
  return {items:[...found.values()],partial:partial&&(found.size<limit||newOnly)}
}

const topics = [
  {terms:/\b(?:sites?|websites?|institucional|landing page|paginas?|portais|portal)\b/,label:'site institucional, página ou portal'},
  {terms:/\b(?:automacao|agendamento|agenda|atendimento automatizado|integracao|api|processo manual)\b/,label:'automação de atendimento, agendamento ou integração'},
  {terms:/\b(?:crm|erp|funil|pipeline|controle comercial)\b/,label:'CRM, ERP ou controle comercial'},
  {terms:/\b(?:e-commerce|ecommerce|loja virtual|catalogo|checkout)\b/,label:'e-commerce, loja virtual ou catálogo'},
]
const signals = [
  {kind:'request',pattern:/\b(?:procuramos|buscamos|solicitamos|precisamos|contratacao de fornecedor|solicitacao de propostas|aviso de contratacao|objeto da contratacao)\b/,label:'uma solicitação pública'},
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
  return !/(?:^|\.)(?:facebook\.com|instagram\.com|linkedin\.com|wa\.me|google\.com(?:\.br)?|linktr\.ee|exa\.ai|doctoralia\.com\.br|tripadvisor\.com(?:\.br)?|solutudo\.com\.br|econodata\.com\.br|guiamais\.com\.br|telelistas\.net|reclameaqui\.com\.br)$/.test(host)
}

const webNiches: [RegExp,string][] = [
  [/dentist|odontolog|ortodont/,'clínica odontológica, dentista, odontologia, ortodontia'],
  [/restaur|churrascaria|cantina/,'restaurante, churrascaria, cantina, gastronomia'],
  [/energia solar|fotovolta/,'energia solar, fotovoltaica'],
]
const genericTerms=new Set(['empresa','empresas','servico','servicos','para','brasil','privada','privadas','atendimento','clinica','clinicas','negocio','negocios'])
const escapePattern=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
const searchableTopics = (criteria:SearchInput) => topics.filter(topic=>[criteria.service,criteria.needs,criteria.profile,criteria.product].some(value=>topic.terms.test(fold(value))))

function exaPost(ctx:ResearchContext,key:string,path:string,step:string,body:JsonObject){
  return request(ctx,'exa',step,new URL(path,'https://api.exa.ai/'),{
    method:'POST',headers:{'Content-Type':'application/json','x-api-key':key},body:JSON.stringify(body),
  })
}

const compactName=(name:string)=>words(name).join('')
function commercialName(title:unknown,content:string,url:string) {
  const host=domain(url).split('.')[0]
  const names=clean(title,220).split(/\s+[|–—-]\s+|\s*\|\s*/).filter(name=>{
    const identity=fold(name)
    return identity.length>=4&&content.includes(identity)&&!/^(?:home\b|inicio\b|contato\b|empresas\b|lista\b|melhores\b|encontre\b|edital\b|licitacao\b|aviso de\b|(?:clinica odontologica|dentista|restaurante|energia solar) (?:em|de)\b)/.test(identity)
  })
  return names.find(name=>compactName(name).length>=4&&host.includes(compactName(name)))??names[0]
}


async function discoverWeb(criteria:SearchInput,key:string,ctx:ResearchContext) {
  const niche=webNiches.find(([pattern])=>pattern.test(fold(criteria.niche)))?.[1]??criteria.niche
  const area=[criteria.region,criteria.city,stateNames[criteria.state]??criteria.state,'Brasil'].filter(Boolean).join(', ')
  const terms=words(niche).filter(word=>!genericTerms.has(word))
  const topicLabels=searchableTopics(criteria).map(topic=>topic.label)
  const activity=terms.length ? `Atividade: ${niche}.` : ''
  const purpose=topicLabels.length ? `Sinais: solicitação pública de fornecedor, processo manual ou expansão relacionados a ${topicLabels.join(', ')}.` : ''
  const query=`Sites oficiais de empresas e estabelecimentos no Brasil. ${activity} Localidade: ${area}. ${purpose}${privateOnly(criteria.niche)?' Somente estabelecimentos particulares.':''}`
  const search=await exaPost(ctx,key,'/search','search',{query,type:'lite',numResults:10})
  if(!Array.isArray(search.results))throw new InputError('A pesquisa web não retornou resultados válidos.',503)
  const candidates=new Map<string,string>()
  for(const hit of rows(search.results)){
    const url=publicLink(hit.url)
    if(url&&officialDomain(domain(url))&&!candidates.has(domain(url)))candidates.set(domain(url),url)
  }
  const urls=[...candidates.values()].slice(0,6)
  if(!urls.length)return {items:[],partial:false,pending:0}
  await ctx.progress?.(`Exa encontrou ${urls.length} páginas. Conferindo as fontes originais…`)
  const now=ctx.now??new Date()
  const items:Opportunity[]=[]
  const recovered=new Set<string>()
  for(let offset=0;offset<urls.length;offset+=3){
    const batch=urls.slice(offset,offset+3)
    let pages:JsonObject
    try {
      await wait(budgets.exa.intervalMs,undefined,{signal:ctx.signal})
      pages=await exaPost(ctx,key,'/contents',offset?'contents_2':'contents',{urls:batch,text:{maxCharacters:5500},livecrawlTimeout:2500})
      if(!Array.isArray(pages.results))continue
    } catch {
      if(ctx.signal.aborted)break
      continue
    }
    for(const page of rows(pages.results)){
    const url=publicLink(page.url)
    if(!url||!batch.includes(url)||recovered.has(url))continue
    const body=typeof page.text==='string'?page.text.slice(0,5500):''
    if(!body.trim())continue
    recovered.add(url)
    const content=fold(body.slice(0,2000))+' '+fold(body.slice(2000,4000))+' '+fold(body.slice(4000))
    const name=commercialName(page.title,content,url)
    if(!name)continue
    const verifiedActivity=terms.some(term=>content.includes(term))
    if(!verifiedActivity||privateOnly(criteria.niche)&&(/\.gov\.br$/.test(domain(url))||publicEntity(name)))continue
    const state=criteria.state.toLowerCase(), stateName=fold(stateNames[criteria.state])
    const locationLines=body.split(/\n|[.;]\s/).map(fold).filter(Boolean)
    const place=locationLines.find(line=>{
      if(criteria.city&&!new RegExp('(?:^|[^a-z0-9])'+escapePattern(fold(criteria.city))+'(?:$|[^a-z0-9])').test(line))return false
      if(criteria.region&&!line.includes(fold(criteria.region)))return false
      if(state)return (stateName&&line.includes(stateName))||new RegExp('\\b'+state+'\\b').test(line)
      return /\bbrasil\b/.test(line)||/\.br$/.test(domain(url))
    })
    if(!place)continue
    const signal=sourceSignal(body,url,criteria.service,page.publishedDate,now)
    items.push({name,address:[street(place),criteria.region,criteria.city,criteria.state].filter(Boolean).join(', ')||'Brasil',website:new URL(url).origin,
      source:'Exa',sourceKey:domain(url)+'|'+brand(name),sourceUrl:url,checkedAt:now.toISOString(),confidence:'verified',activity:criteria.niche,
      evidence:[...(signal?[signal]:[]),{kind:'identity',url,fact:'A página identifica a empresa, sua atividade e a localidade pesquisada.',publishedOn:null}]})
    }
    if(offset+3<urls.length)await ctx.progress?.(`Exa verificou ${items.length} empresas. Conferindo as páginas restantes…`)
  }
  const pending=urls.length-recovered.size
  return {items,pending,partial:pending>0||urls.length<candidates.size}
}

export async function researchLeads(criteria:SearchInput,keys:{geoapify?:string;exa?:string},ctx:ResearchContext) {
  const useMap=Boolean(keys.geoapify&&categoryFor(criteria.niche)&&(criteria.city||criteria.region))
  const useWeb=Boolean(keys.exa&&(criteria.mode==='smart'||!useMap||privateOnly(criteria.niche)))
  type ProviderResult={items:Opportunity[];partial:boolean;pending?:number}
  const providers: {name:string;run:Promise<ProviderResult>}[]=[]
  if(useMap)providers.push({name:'Geoapify',run:collectPlaces(criteria,keys.geoapify!,ctx)})
  if(useWeb)providers.push({name:'Exa',run:discoverWeb(criteria,keys.exa!,ctx)})
  if(!providers.length)throw new InputError('Pesquisa web indisponível para este nicho.',503)
  const results=await Promise.allSettled(providers.map(provider=>provider.run))
  const failures=results.flatMap((result,index)=>result.status==='rejected'?[providers[index].name]:[])
  if(failures.length===results.length)throw (results[0] as PromiseRejectedResult).reason
  const items:Opportunity[]=[]
  let partial=failures.length>0
  let pending=0
  for(const result of results){
    if(result.status!=='fulfilled')continue
    partial ||= result.value.partial
    pending+=result.value.pending??0
    for(const lead of result.value.items){
      const matches=items.filter(item=>{
        if(item.source===lead.source||!item.website||!lead.website||domain(item.website)!==domain(lead.website)||brand(item.name)!==brand(lead.name))return false
        const mappedUnit=unit(item.address),webUnit=unit(lead.address)
        return mappedUnit&&webUnit?mappedUnit===webUnit:fold(item.name)===fold(lead.name)
      })
      const match=matches.length===1?matches[0]:null
      if(!match){items.push(lead);continue}
      const existing=new Set(match.evidence.map(fact=>fact.kind+'|'+fact.url))
      match.evidence=[...lead.evidence.filter(fact=>fact.kind!=='identity'&&!existing.has(fact.kind+'|'+fact.url)),...match.evidence,
        ...lead.evidence.filter(fact=>fact.kind==='identity'&&!existing.has(fact.kind+'|'+fact.url))]
      match.provenance=[{source:'Geoapify',url:match.sourceUrl},{source:'Exa',url:lead.sourceUrl}]
      match.confidence='verified'
      match.activity=lead.activity
    }
  }
  const filtered=items.filter(item=>!criteria.onlyContact||item.website||item.phone)
  if(criteria.mode==='smart')filtered.sort((a,b)=>Number(b.evidence.some(fact=>fact.kind==='request'))-Number(a.evidence.some(fact=>fact.kind==='request'))||Number(b.confidence==='verified')-Number(a.confidence==='verified'))
  const details=failures.length?[`Fonte indisponível: ${failures.join(', ')}.`]:[]
  if(pending)details.push(pending===1?'1 página pendente de verificação.':`${pending} páginas pendentes de verificação.`)
  if(partial&&!details.length)details.push('A pesquisa atingiu o limite de consulta ou recuperou apenas parte das fontes.')
  return {items:filtered,partial,detail:details.join(' ')||null}
}
