import assert from 'node:assert/strict'
import test from 'node:test'
import { collectPlaces, sourceSignal, collectSignals, type ResearchContext } from './lead-research'
import { scoreLead, searchInput } from './lead-intelligence'

const criteria = searchInput({mode:'local',niche:'Clínicas odontológicas',city:'Salto',state:'SP',limit:5})
const now = new Date('2026-11-30T12:00:00Z')
const feature = (id: string, extra: Record<string, unknown> = {}) => ({properties:{
  name:'Clínica Exemplo',place_id:id,categories:['healthcare.dentist'],formatted:'Rua Um, 10, Salto, SP',
  city:'Salto',state:'São Paulo',country_code:'br',website:'https://clinica.example.org',
  datasource:{sourcename:'openstreetmap',raw:{osm_type:'n',osm_id:123}},...extra,
}})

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
  const lead={name:'Clínica Exemplo',address:'Salto',website:'https://clinica.example.org',source:'Geoapify' as const,sourceKey:'a',
    sourceUrl:'https://www.openstreetmap.org/node/123',checkedAt:now.toISOString(),evidence:[]}
  const ctx:ResearchContext={signal:new AbortController().signal,now,reserve:async()=>{},
    fetcher:async(input,init)=>{
      const path=new URL(String(input)).pathname;assert.equal(init?.redirect,'error')
      if(path==='/search')return Response.json({results:[{url,text:'Procuramos fornecedor para site institucional.'},{url:'https://other.example.org/page'}]})
      foundContent=true
      assert.deepEqual(JSON.parse(String(init?.body)).urls,[url])
      return Response.json({results:[{url,text:'Conheça nossos serviços.',publishedDate:'2026-11-27'}]})
    }}
  const result=await collectSignals([lead],'Site institucional','test-key',ctx)
  assert.ok(foundContent)
  assert.equal(result[0].evidence.length,0)
})
