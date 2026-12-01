import assert from 'node:assert/strict'
import test from 'node:test'
import { collectPlaces, sourceSignal, researchLeads, type ResearchContext } from './lead-research'
import { leadIdentity, scoreLead, searchInput, type Opportunity } from './lead-intelligence'

const criteria = searchInput({mode:'local',niche:'Clínicas odontológicas',city:'Salto',state:'SP',limit:5})
const now = new Date('2026-11-30T12:00:00Z')
const feature = (id: string, extra: Record<string, unknown> = {}) => ({properties:{
  name:'Clínica Exemplo',place_id:id,categories:['healthcare.dentist'],formatted:'Rua Um, 10, Salto, SP',
  city:'Salto',state:'São Paulo',country_code:'br',website:'https://clinica.example.org',
  datasource:{sourcename:'openstreetmap',raw:{osm_type:'n',osm_id:123}},...extra,
}})

test('a second Exa extraction failure preserves verified first-batch companies and counts pending pages',async()=>{
  const input=searchInput({mode:'smart',niche:'restaurantes',city:'Itu',state:'SP',service:'site institucional',level:'quick',limit:5})
  const urls=['cafundoitu','a','b','c'].map(host=>`https://${host}.example.org/`)
  const steps:string[]=[]
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async(_,step)=>{steps.push(step)},fetcher:async(target,init)=>{
    if(new URL(String(target)).pathname==='/search')return Response.json({results:urls.map(url=>({url}))})
    if(JSON.parse(String(init?.body)).urls.includes(urls[3]))return new Response(null,{status:503})
    return Response.json({results:[{url:urls[0],title:'Restaurante em Itu - Cafundó Itu | Início',text:'Cafundó Itu Restaurante e Café. Endereço: Rua Joaquim Correa, 75 - Itu/SP.'}]})
  }}
  const result=await researchLeads(input,{exa:'test-key'},ctx)
  assert.deepEqual(steps,['search','contents','contents_2'])
  assert.equal(result.partial,true)
  assert.match(result.detail??'',/3 páginas pendentes/)
  assert.equal(result.items[0]?.name,'Cafundó Itu')
})

test('Cafundó source variants share a stable unit key across searches without merging a different address',()=>{
  const map:Opportunity={name:'Cafundó Itu - Restaurante & Cafeteria',website:'https://cafundoitu.com.br/',address:'Rua Joaquim Correa, 75 – Itu, SP',source:'Geoapify',sourceKey:'mapped',sourceUrl:'https://www.openstreetmap.org/node/1',checkedAt:now.toISOString(),evidence:[]}
  const web:Opportunity={...map,name:'Cafundó Itu Restaurante e Café',website:'https://www.cafundoitu.com.br/',address:'Rua Joaquim Corrêa, 75, Itu/SP',source:'Exa',sourceKey:'web'}
  const city={city:'Itu',state:'SP',region:''}
  assert.equal(leadIdentity(map,city),leadIdentity(web,{...city,region:'Centro'}))
  assert.notEqual(leadIdentity(map,city),leadIdentity({...web,address:'Rua Joaquim Corrêa, 95, Itu/SP'},city))
})

test('web discovery survives Geoapify failure and requires the retrieved page to verify sector and location',async()=>{
  const input=searchInput({mode:'smart',niche:'clínicas odontológicas privadas',city:'Salto',state:'SP',service:'site institucional',level:'quick',limit:5})
  const official='https://sorriso.example.org/comunicados'
  const other='https://outracidade.example.org/comunicados'
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async()=>{},fetcher:async(target)=>{
    const url=new URL(String(target))
    if(url.hostname==='api.geoapify.com')return new Response(null,{status:503})
    if(url.pathname==='/search')return Response.json({results:[{url:official},{url:other}]})
    return Response.json({results:[{url:official,title:'Sorriso Integrado | Clínica odontológica',publishedDate:'2026-11-28',text:'Sorriso Integrado é uma clínica odontológica. Endereço: Rua Um, 10, Salto - SP. Procuramos fornecedor para reformular nosso site institucional.'},{url:other,title:'Sorriso Itu | Clínica odontológica',text:'Sorriso Itu é uma clínica odontológica. Endereço: Rua Um, 10, Itu - SP.'}]})
  }}
  const result=await researchLeads(input,{geoapify:'test-key',exa:'test-key'},ctx)
  assert.equal(result.partial,true)
  assert.equal(result.items.length,1)
  assert.equal(result.items[0].source,'Exa')
  assert.equal(result.items[0].evidence.some(fact=>fact.kind==='request'),true)
})

test('a niche without a Geoapify category uses bounded web discovery in local mode',async()=>{
  const input=searchInput({mode:'local',niche:'energia solar',city:'Campinas',state:'SP',limit:5})
  const page='https://helio.example.org/'
  const calls:string[]=[]
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async(provider,step)=>{calls.push(provider+':'+step)},fetcher:async(target)=>{
    const url=new URL(String(target));assert.equal(url.hostname,'api.exa.ai')
    if(url.pathname==='/search')return Response.json({results:[{url:page}]})
    return Response.json({results:[{url:page,title:'Hélio Energia | Instalação de energia solar',text:'Hélio Energia instala sistemas de energia solar. Endereço: Rua Dois, 20, Campinas - SP.'}]})
  }}
  const result=await researchLeads(input,{geoapify:'test-key',exa:'test-key'},ctx)
  assert.deepEqual(calls,['exa:search','exa:contents'])
  assert.equal(result.items[0]?.source,'Exa')
})

test('Geoapify uses the resolved Brazilian boundary and retains only attributed and bounded data', async () => {
  const steps:string[]=[]
  let calls=0
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async (_provider,step)=>{steps.push(step)},
    fetcher:async(input,init)=>{
      const url=new URL(String(input));assert.equal(url.hostname,'api.geoapify.com');assert.equal(init?.redirect,'error')
      if(++calls===1){
        assert.equal(url.searchParams.get('filter'),'countrycode:br')
        return Response.json({results:[{city:'Salto',state_code:'SP',country_code:'br',result_type:'city',place_id:'ab12'}]})
      }
      assert.equal(url.searchParams.get('filter'),'place:ab12')
      assert.equal(url.searchParams.get('categories'),'healthcare.dentist')
      return Response.json({features:[feature('c123'),feature('a123',{country_code:'ar'}),feature('b123',{datasource:{sourcename:'unknown'}})]})
    }}
  const found=await collectPlaces(criteria,'test-key',ctx)
  assert.deepEqual(steps,['boundary','places'])
  assert.equal(found.items.length,1)
  assert.equal(found.items[0].sourceUrl,'https://www.openstreetmap.org/node/123')
  assert.equal(found.items[0].source,'Geoapify')
})

test('Geoapify excludes a public dental unit and pages beyond the first batch of duplicates',async()=>{
  const privateCriteria=searchInput({mode:'local',niche:'clínicas odontológicas privadas',city:'Salto',state:'SP',limit:5})
  const offsets:string[]=[]
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async()=>{},fetcher:async(input)=>{
    const url=new URL(String(input))
    if(url.pathname==='/v1/geocode/search')return Response.json({results:[{city:'Salto',state_code:'SP',country_code:'br',result_type:'city',place_id:'ab12'}]})
    offsets.push(url.searchParams.get('offset')??'')
    if(offsets.length===1)return Response.json({features:[feature('city-unit',{name:'Centro Municipal de Odontologia'}),...Array.from({length:9},()=>feature('private-clinic'))]})
    return Response.json({features:[feature('private-clinic')]})
  }}
  const result=await collectPlaces(privateCriteria,'test-key',ctx)
  assert.deepEqual(offsets,['0','10'])
  assert.deepEqual(result.items.map(item=>item.name),['Clínica Exemplo'])
})

test('public copy selling websites does not count as demand and dated first-party requests may inform priority',()=>{
  const place={...feature('c123').properties,name:'Clínica Exemplo'}
  const url='https://clinica.example.org/comunicados'
  assert.equal(sourceSignal('Fazemos sites institucionais para outras empresas.',url,'Site institucional','2026-11-28',now),null)
  assert.equal(sourceSignal('Procuramos fornecedor para reformular nosso site institucional.',url,'Site institucional',null,now),null)
  const evidence=sourceSignal('Procuramos fornecedor para reformular nosso site institucional.',url,'Site institucional','2026-11-28',now)
  assert.equal(evidence?.kind,'request')
  assert.ok(scoreLead({name:place.name,address:'Salto',website:url,source:'Geoapify',sourceKey:'a',sourceUrl:url,checkedAt:now.toISOString(),evidence:evidence?[evidence]:[]},'Site institucional',now).value>=50)
})

test('Exa search snippets do not qualify a lead without contents retrieved from its official domain',async()=>{
  const url='https://clinica.example.org/comunicados'
  let foundContent=false
  const smart=searchInput({mode:'smart',niche:'clínicas odontológicas',city:'Salto',state:'SP',service:'Site institucional',level:'quick',limit:5})
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async()=>{},
    fetcher:async(input,init)=>{
      const path=new URL(String(input)).pathname;assert.equal(init?.redirect,'error')
      if(path==='/search')return Response.json({results:[{url,text:'Procuramos fornecedor para site institucional.'},{url:'https://other.example.org/page'}]})
      foundContent=true
      assert.deepEqual(JSON.parse(String(init?.body)).urls,[url,'https://other.example.org/page'])
      return Response.json({results:[{url,title:'Clínica Exemplo | Odontologia',text:'Clínica Exemplo presta serviços de odontologia. Endereço em Salto - SP.',publishedDate:'2026-11-27'}]})
    }}
  const result=await researchLeads(smart,{exa:'test-key'},ctx)
  assert.ok(foundContent)
  assert.deepEqual(result.items[0].evidence.map(fact=>fact.kind),['identity'])
})
