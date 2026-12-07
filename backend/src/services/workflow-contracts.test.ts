import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const directory='../docs/integrations/n8n/'
function flow(key:string){return JSON.parse(readFileSync(directory+'abelha-'+key+'.json','utf8'))}
function execute(key:string,name:string,json:any,extra:Record<string,unknown>={}) {
  const node=flow(key).nodes.find((n:any)=>n.name===name)
  assert.ok(node,'Exported node missing: '+name)
  return vm.runInNewContext('(function(){'+node.parameters.jsCode+'})()',{$json:json,$input:{item:{json},all:()=>[{json}]},...extra},{timeout:1000})
}

test('capture extracts contact fields, classifies explicitly by rules and preserves a stable source event',()=>{
  const input={body:{event_id:'form-123',name:'Contato sintético',message:'Preciso de um site institucional. Email: teste@example.invalid; WhatsApp: +55 (11) 99999-9999',organization_id:'ignored'}}
  const result=execute('leads-capture','Extrair e classificar',input).json
  assert.equal(result.email,'teste@example.invalid');assert.equal(result.phone,'5511999999999');assert.equal(result.event_id,'form-123');assert.equal(result.source,'form');assert.match(result.classification,/regra.*Site institucional/i);assert.equal(result.organization_id,undefined)
  assert.equal(JSON.stringify(result),JSON.stringify(execute('leads-capture','Extrair e classificar',input).json))
  assert.throws(()=>execute('leads-capture','Extrair e classificar',{body:{name:'Sem evento',message:'Texto'}}),/event_id/)
})

test('search validates public query input and stages only identified OSM results for human review',()=>{
  assert.equal(execute('leads-search','Validar busca',{body:{niche:'dentists',city:'Campinas',limit:2}}).json.limit,2)
  for(const body of [{niche:'arbitrary',city:'A',limit:1},{niche:'dentists',city:'A";out;',limit:1},{niche:'dentists',city:'A',limit:51}])assert.throws(()=>execute('leads-search','Validar busca',{body}))
  const result=execute('leads-search','Separar resultados',{items:[{source:'OpenStreetMap',source_key:'node/123',name:'Teste',niche:'Clínicas',queried_at:'2026-11-12T12:00:00Z'}]} as any)
  assert.equal(result[0].json.source_key,'node/123')
  assert.throws(()=>execute('leads-search','Separar resultados',{items:[{source_key:'../../tick'}]}),/OpenStreetMap/)
})

test('four workflows stay inactive with private retention and only one tick scheduler',()=>{
  const keys=['leads-capture','leads-search','finance-reminder','subscriptions-alerts']
  const workflows=keys.map(flow)
  const integrationPaths=['/leads/capture','/leads/search','/leads/stage','/tick']
  for(const workflow of workflows){
    assert.equal(workflow.active,false)
    assert.equal(workflow.settings.timezone,'America/Sao_Paulo')
    assert.equal(workflow.settings.saveManualExecutions,false)
    assert.equal(workflow.settings.saveDataSuccessExecution,'none')
    assert.equal(workflow.settings.saveDataErrorExecution,'none')
    for(const node of workflow.nodes.filter((n:any)=>n.type.endsWith('.webhook')))
      assert.equal(node.parameters.authentication,'headerAuth')
    for(const node of workflow.nodes.filter((n:any)=>n.type.endsWith('.httpRequest'))){
      const url=new URL(node.parameters.url)
      assert.equal(url.origin,'https://abelha-gestor-api.onrender.com')
      assert.ok(integrationPaths.includes(url.pathname.slice('/api/v1/integrations'.length)))
      assert.equal(node.parameters.options.redirect.redirect.followRedirects,false)
    }
  }
  assert.equal(workflows.flatMap(workflow=>workflow.nodes).filter(n=>n.type.endsWith('.scheduleTrigger')).length,1)
  assert.equal(flow('finance-reminder').nodes.filter((n:any)=>n.type.endsWith('.scheduleTrigger')).length,1)
})
