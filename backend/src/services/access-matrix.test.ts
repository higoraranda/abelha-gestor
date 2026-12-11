import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { Module } from 'node:module'
import { resolve } from 'node:path'
import express from 'express'
import postgres from 'postgres'
import bcrypt from 'bcryptjs'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'

import { businessDay } from './crm'
type Route={endpoint:string;method:string;route:string;kind:string;module:string}
type Check={case:string;status:number;verdict:'positive'|'negative'}
const {inventory,sourceFingerprint,receiptPath}=require(resolve('scripts/map-access.cjs')) as {
  inventory:()=>Route[];sourceFingerprint:()=>string;receiptPath:string
}
const dummyId='11111111-1111-4111-8111-111111111111'
const loginSecret='synthetic-loopback-auth-coverage-secret-only'
const codexToken='synthetic-loopback-dedicated-codex-token'
const automationToken='synthetic-loopback-automation-token-not-live'
const githubSecret='synthetic-loopback-github-not-remote'
const evolutionSecret='synthetic-loopback-evolution-not-remote'
const publicKinds=new Set(['public','invite','reset'])
const services=new Set(['automation'])
const defaultModel={version:1,name:'Modelo sintético',baseCents:1000,monthlyCents:0,discountBps:0,lines:[]}

test('parametric route authorization in production routers over real synthetic Auth.js sessions',async t=>{
  const sourceDigest=sourceFingerprint(), all=inventory()
  const exact=new Map(all.map(row=>[row.endpoint,row]))
  const checks=new Map<string,Check[]>(),auth:Check[]=[]
  const expectation=(endpoint:string,name:string,status:number,wanted:number,verdict:Check['verdict'])=>{
    assert.equal(status,wanted,endpoint+': '+name)
    const entry=checks.get(endpoint)??[]
    entry.push({case:name,status,verdict});checks.set(endpoint,entry)
  }
  delete process.env.ABELHA_INVITE_OTP_REQUIRED
  Object.assign(process.env,{
    NODE_ENV:'test',PORT:'0',ABELHA_REQUIRE_LOGIN:'true',
    DATABASE_URL:'postgres://synthetic:synthetic@127.0.0.1:1/never_connect',
    DOTENV_CONFIG_PATH:'missing-synthetic-authorization-fixture.env',
    AUTH_SECRET:loginSecret,ABELHA_CODEX_REPORT_TOKEN:codexToken,
    ABELHA_INTEGRATION_TOKEN:automationToken,GITHUB_WEBHOOK_SECRET:githubSecret,
    EVOLUTION_WEBHOOK_SECRET:evolutionSecret,EVOLUTION_ALLOWED_ORIGINS:'',
    ABELHA_CODEX_PROJECTS_JSON:'[]',ABELHA_CODEX_PROJECT_ID:'',PRICE_ALLOWED_HOSTS:'',
    ABELHA_OTP_SECRET:'synthetic-loopback-otp-test-only-nonsecret',
    ABELHA_OTP_RESEND_API_KEY:'synthetic-test-mail-adapter',
    ABELHA_OTP_FROM:'synthetic@example.invalid',ABELHA_OWNER_RECOVERY_EMAIL:'',
    VAPID_PRIVATE_KEY:'',VAPID_PUBLIC_KEY:'',VAPID_SUBJECT:'',
  })
  const bootstrap=new PGlite()
  let pg:PGlite|undefined,wire:PGLiteSocketServer|undefined,sql:ReturnType<typeof postgres>|undefined
  let server:ReturnType<typeof express.application.listen>|undefined
  const dbPath=require.resolve('../db/index')
  const savedModule=require.cache[dbPath]
  const mailbox=new Map<string,string>()
  let resendCalls=0
  let origin=''
  const originalFetch=globalThis.fetch
  t.mock.method(globalThis,'fetch',async(input:URL|RequestInfo,options?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:input.toString())
    if(url.origin===origin&&origin)return originalFetch(input,options)
    if(url.origin==='https://api.geoapify.com'){
      assert.equal(options?.redirect,'error')
      assert.equal(url.searchParams.get('apiKey'),'geo-test-only')
      if(url.pathname==='/v1/geocode/search')return Response.json({results:[
        {city:'Itu',state_code:'SP',country_code:'br',result_type:'city',place_id:'testboundary'},
      ]})
      assert.equal(url.searchParams.get('filter'),'place:testboundary')
      return Response.json({features:[{properties:{
        name:'Oficina Geo sintética',place_id:'testpoi',formatted:'Rua Um, 10, Itu',city:'Itu',
        country_code:'br',state_code:'SP',website:'https://empresa.example.com',
        datasource:{sourcename:'openstreetmap',raw:{osm_type:'node',osm_id:72199}},
      }}]})
    }
    if(url.origin==='https://api.exa.ai'){
      assert.equal(options?.redirect,'error')
      const page='https://empresa.example.com/novidades'
      if(url.pathname==='/search')return Response.json({results:[{url:page}]})
      assert.equal(url.pathname,'/contents')
      return Response.json({results:[{url:page,title:'Oficina Geo sintética | Oficina',publishedDate:new Date().toISOString(),text:'Oficina Geo sintética, reparação automotiva. Atendemos em Itu - SP. Buscamos um fornecedor para criar nosso site institucional.'}]})
    }
    if(url.href==='https://overpass-api.de/api/interpreter'){
      assert.equal(options?.redirect,'error')
      assert.match(String(options?.body),/BR-SP/)
      return Response.json({elements:[
        {type:'area',id:360001},
        {type:'node',id:62199,tags:{name:'Oficina sintética',website:'https://oficina.example.com/',phone:'5555555555'}},
      ]})
    }
    if(url.href==='https://api.resend.com/emails'){
      resendCalls++
      const value=JSON.parse(String(options?.body)) as {to:string[];text:string}
      assert.equal(value.to.every(address=>address.endsWith('@example.invalid')),true)
      const code=value.text.match(/(?:^|\n)(\d{6})(?:\n|$)/)?.[1]
      if(code)mailbox.set(value.to[0],code)
      return Response.json({id:'synthetic-mail-only'})
    }
    throw Error('A fixture recusa chamadas externas.')
  })
  try{
    await bootstrap.exec('CREATE DATABASE abelha_homologacao')
    pg=new PGlite({database:'abelha_homologacao',loadDataDir:await bootstrap.dumpDataDir()})
    await pg.exec(readFileSync('src/db/homologation/bootstrap-empty.sql','utf8'))
    const ownerPassword='synthetic fixture owner password'
    const memberPassword='synthetic fixture member password'
    const [ownerIds]=(await pg.query<{id:string;organization_id:string}>(`
      WITH org AS (INSERT INTO organizations(name) VALUES('Carteira sintética A') RETURNING id)
      INSERT INTO users(organization_id,name,email,password_hash) SELECT id,'Titular sintético','owner@example.invalid',$1 FROM org RETURNING id,organization_id
    `,[await bcrypt.hash(ownerPassword,4)])).rows
    const leadMigration = '20261130_saas_lead_intelligence.sql'
    for(const name of readdirSync('src/db/migrations').filter(name=>name!==leadMigration && /^202611(?:25|26|27|28|29|30)_.*\.sql$/.test(name)).sort())await pg.exec(readFileSync('src/db/migrations/'+name,'utf8'))
    await pg.query('INSERT INTO saas_platform_owner (organization_id,user_id) VALUES ($1,$2)',[ownerIds.organization_id,ownerIds.id])
    await pg.exec(readFileSync('src/db/migrations/'+leadMigration,'utf8'))
    await pg.exec(readFileSync('src/db/migrations/20261201_saas_lead_research.sql','utf8'))
    await pg.query("INSERT INTO saas_organization_plans(organization_id,plan_code,source) VALUES($1,'pro','manual')",[ownerIds.organization_id])
    await pg.exec(readFileSync('src/db/migrations/20261201_saas_growth.sql','utf8'))
    await pg.exec(readFileSync('src/db/migrations/20261210_finance_income.sql','utf8'))
    const [ordinaryOwner]=(await pg.query<{id:string;organization_id:string}>(`
      WITH org AS (INSERT INTO organizations(name) VALUES('Organização comum') RETURNING id)
      INSERT INTO users(organization_id,name,email,password_hash,account_role)
      SELECT id,'Proprietário comum','other-owner@example.invalid',$1,'owner' FROM org RETURNING id,organization_id
    `,[await bcrypt.hash(ownerPassword,4)])).rows
    await pg.query(`INSERT INTO users(organization_id,name,email,password_hash,account_role)
      VALUES($1,'Outro proprietário','same-org-owner@example.invalid',$2,'owner')`,[ownerIds.organization_id,await bcrypt.hash(ownerPassword,4)])
    const [project]=(await pg.query<{id:string}>(`INSERT INTO personal_projects(organization_id,user_id,name,repository)
      VALUES($1,$2,'Projeto sintético permitido','https://github.com/example/authorized') RETURNING id`,[ownerIds.organization_id,ownerIds.id])).rows
    Object.assign(process.env,{
      ABELHA_INTEGRATION_ORGANIZATION_ID:ownerIds.organization_id,ABELHA_INTEGRATION_USER_ID:ownerIds.id,
      ABELHA_CODEX_PROJECTS_JSON:JSON.stringify([{id:project.id,repository:'https://github.com/example/authorized'}]),
      ABELHA_COMMERCIAL_ORGANIZATION_IDS:ownerIds.organization_id,
      ABELHA_COMMERCIAL_LINK_SECRET:'synthetic-loopback-commercial-link-only',
    })
    wire=new PGLiteSocketServer({db:pg,host:'127.0.0.1',port:0});await wire.start()
    sql=postgres('postgresql://postgres:postgres@'+wire.getServerConn()+'/postgres',{ssl:false,max:1})
    // Replace only the transport, not a route or guard. The actual app is started
    // with an ephemeral loopback listener; all sessions are issued by Auth.js.
    const shim=new Module(dbPath);shim.filename=dbPath;shim.loaded=true;shim.exports={db:sql};require.cache[dbPath]=shim
    const originalListen=express.application.listen
    express.application.listen=function(this:typeof express.application,...args:unknown[]){
      assert.equal(args[0],0);assert.equal(args[1],'127.0.0.1')
      server=Reflect.apply(originalListen,this,args) as NonNullable<typeof server>
      return server
    } as typeof originalListen
    try{await import('../app')}finally{express.application.listen=originalListen}
    assert.ok(server)
    await new Promise<void>(resolve=>server!.listening?resolve():server!.once('listening',resolve))
    const address=server.address();assert.ok(address&&typeof address==='object')
    origin='http://127.0.0.1:'+address.port
    process.env.AUTH_URL=origin
    process.env.FRONTEND_URL=origin
    const {authConfig}=await import('../auth.config')
    authConfig.logger={error(){},warn(){},debug(){}}
    function browser(){
      const jar=new Map<string,string>()
      return async(path:string,options:{method?:string;data?:object|URLSearchParams;headers?:Record<string,string>}={})=>{
        const form=options.data instanceof URLSearchParams
        const response=await fetch(origin+path,{
          method:options.method??'GET',redirect:'manual',signal:AbortSignal.timeout(7000),
          headers:{Cookie:[...jar].map(([k,v])=>k+'='+v).join('; '),
            ...(options.data?{'Content-Type':form?'application/x-www-form-urlencoded':'application/json','X-Abelha-Client':'web'}:{}),
            ...(form?{'X-Auth-Return-Redirect':'1'}:{}),...options.headers},
          body:form?options.data!.toString():options.data?JSON.stringify(options.data):undefined,
        })
        for(const cookie of response.headers.getSetCookie()){
          const [entry]=cookie.split(';'), split=entry.indexOf('='), key=entry.slice(0,split), value=entry.slice(split+1)
          if(/max-age=0/i.test(cookie)||!value)jar.delete(key);else jar.set(key,value)
        }
        return response
      }
    }
    type Browser=ReturnType<typeof browser>
    async function signIn(request:Browser,email:string,password:string,label:string){
      const csrf=await request('/api/auth/csrf');assert.equal(csrf.status,200)
      const {csrfToken}=await csrf.json() as {csrfToken:string};assert.ok(csrfToken)
      const callback=await request('/api/auth/callback/credentials',{method:'POST',data:new URLSearchParams({csrfToken,email,password,redirect:'false'})})
      assert.equal(callback.status,200)
      assert.equal(new URL((await callback.json() as {url:string}).url,origin).searchParams.has('error'),false)
      const response=await request('/api/auth/session')
      assert.equal(response.status,200);const session=await response.json() as {user:{id:string;organizationId:string;role:string;betaTester?:boolean}}
      assert.ok(session.user?.id)
      auth.push({case:'GET /api/auth/csrf · '+label,status:csrf.status,verdict:'positive'},{case:'POST /api/auth/callback/credentials · '+label,status:callback.status,verdict:'positive'},{case:'GET /api/auth/session · '+label,status:response.status,verdict:'positive'})
      return session.user
    }
    function rowPath(endpoint:string){const rule=exact.get(endpoint);assert.ok(rule,'Endpoint não inventariado: '+endpoint);return rule.route}
    async function exercise(request:Browser,endpoint:string,name:string,wanted:number,verdict:Check['verdict'],options:{data?:object;params?:Record<string,string>;query?:string;headers?:Record<string,string>}={}){
      const target=exact.get(endpoint);assert.ok(target,'Endpoint não inventariado: '+endpoint)
      const method=target.method,path=rowPath(endpoint).replace(/:([A-Za-z]+)/g,(_m,param:string)=>options.params?.[param]??dummyId)+(options.query??'')
      const response=await request(path,{method,...(method!=='GET'?{data:options.data??{}}:{}),headers:options.headers})
        .catch(cause=>{throw new Error(endpoint+': sem resposta para '+name,{cause})})
      expectation(endpoint,name,response.status,wanted,verdict)
      return response
    }
    const anonymous=browser(),owner=browser(),guestA=browser(),guestB=browser(),disabled=browser(),revoked=browser(),freeOwner=browser(),sameOrgOwner=browser()
    await signIn(owner,'owner@example.invalid',ownerPassword,'proprietário')
    await signIn(freeOwner,'other-owner@example.invalid',ownerPassword,'proprietário comum')
    await signIn(sameOrgOwner,'same-org-owner@example.invalid',ownerPassword,'outro proprietário na mesma organização')
    async function invite(request:Browser,email:string,label:string){
      const link=await exercise(owner,'POST /api/v1/account/invites','emissão pelo proprietário · '+label,201,'positive',{data:{email,validityHours:4}})
      const {token}=await link.json() as {token:string}
      const otp=await exercise(request,'POST /api/v1/account/register/code','OTP simulado do convite · '+label,200,'positive',{data:{email,token}})
      const {challengeId}=await otp.json() as {challengeId:string};const code=mailbox.get(email);assert.ok(code)
      await (await exercise(request,'POST /api/v1/account/register','resgate sintético · '+label,201,'positive',{data:{token,email,challengeId,code,name:label,password:memberPassword}})).body?.cancel()
      return signIn(request,email,memberPassword,label)
    }
    const memberA=await invite(guestA,'guest-a@example.invalid','membro A')
    const memberB=await invite(guestB,'guest-b@example.invalid','membro B')
    const memberDisabled=await invite(disabled,'disabled@example.invalid','conta desativada após login')
    const memberRevoked=await invite(revoked,'revoked@example.invalid','sessão a revogar')
    assert.equal(new Set([ownerIds.organization_id,memberA.organizationId,memberB.organizationId,memberDisabled.organizationId,memberRevoked.organizationId]).size,5)
    for(const userId of [memberDisabled.id,memberRevoked.id]){
      await (await exercise(owner,'PATCH /api/v1/member-modules/members/:id/status','proprietário desativa convidado',200,'positive',{data:{active:false},params:{id:userId}})).body?.cancel()
    }
    await (await exercise(owner,'PATCH /api/v1/member-modules/members/:id/status','proprietário reativa sem restaurar JWT',200,'positive',{data:{active:true},params:{id:memberRevoked.id}})).body?.cancel()
    await (await exercise(owner,'PATCH /api/v1/member-modules/members/:id','módulos permitidos para A',200,'positive',{data:{projects:true,calculator:true,finance:true,subscriptions:true},params:{id:memberA.id}})).body?.cancel()
    await (await exercise(owner,'PATCH /api/v1/member-modules/members/:id','módulos desabilitados para B',200,'positive',{data:{projects:false,calculator:false,finance:false,subscriptions:false},params:{id:memberB.id}})).body?.cancel()
    for(const row of all){
      if(publicKinds.has(row.kind))continue
      if(row.kind==='commercialLink'){
        await (await exercise(anonymous,row.endpoint,'link comercial indisponível',404,'negative')).body?.cancel()
        continue
      }
      if(services.has(row.kind)){
        const bad={Authorization:'Bearer synthetic-invalid-credential','X-Hub-Signature-256':'sha256='+'0'.repeat(64),'X-Evolution-Secret':'synthetic-invalid-secret'}
        await (await exercise(anonymous,row.endpoint,'credencial ausente',401,'negative')).body?.cancel()
        await (await exercise(anonymous,row.endpoint,'credencial inválida',401,'negative',{headers:bad})).body?.cancel()
        if(row.kind==='automation'||row.kind==='codex'){
          await (await exercise(anonymous,row.endpoint,'token válido de outra integração',401,'negative',{headers:{Authorization:'Bearer '+(row.kind==='automation'?codexToken:automationToken)}})).body?.cancel()
        }
        continue
      }
      for(const [actor,name] of [[anonymous,'anônimo'],[disabled,'conta desativada'],[revoked,'JWT revogado após reativação']] as const)
        await (await exercise(actor,row.endpoint,name,401,'negative')).body?.cancel()
      if(row.kind==='platformAdmin'){
        await (await exercise(freeOwner,row.endpoint,'proprietário de organização sem privilégio global',403,'negative')).body?.cancel()
        await (await exercise(guestA,row.endpoint,'membro sem privilégio global',403,'negative')).body?.cancel()
      }else if(row.kind==='prospectingPremium'){
        await (await exercise(freeOwner,row.endpoint,'organização Free sem concessão',403,'negative')).body?.cancel()
        await (await exercise(guestA,row.endpoint,'membro sem prospecção',403,'negative')).body?.cancel()
      }else if(row.kind==='saasAccess'){
        const privileged=await exercise(owner,row.endpoint,'titular global',200,'positive')
        assert.equal((await privileged.json() as {platformAdmin:boolean}).platformAdmin,true)
        const free=await exercise(freeOwner,row.endpoint,'proprietário Free sem privilégio global',200,'negative')
        const access=await free.json() as {platformAdmin:boolean;plan:{code:string};features:Record<string,{allowed:boolean}>}
        assert.equal(access.platformAdmin,false)
        assert.equal(access.plan.code,'free')
        assert.equal(access.features['crm.basic'].allowed,true)
        assert.equal(access.features['commercial.proposals'].allowed,false)
      }else if(row.kind==='commercialAccess'){
        const allowed=await exercise(owner,row.endpoint,'proprietário habilitado consulta disponibilidade',200,'positive')
        assert.deepEqual(await allowed.json(),{enabled:true})
        const denied=await exercise(guestA,row.endpoint,'membro consulta disponibilidade sem grant',200,'negative')
        assert.deepEqual(await denied.json(),{enabled:false})
      }else if(row.kind==='owner'||row.kind==='ownerIssuer'||row.kind==='personalOwner'||row.kind==='commercialOwner'||row.kind==='financeIncome'){
        await (await exercise(guestA,row.endpoint,'membro A (outro tenant)',403,'negative')).body?.cancel()
        await (await exercise(guestB,row.endpoint,'membro B (outro tenant)',403,'negative')).body?.cancel()
      }else if(row.kind==='member'){
        await (await exercise(owner,row.endpoint,'proprietário não é titular membro',403,'negative')).body?.cancel()
      }else if(row.kind==='module'){
        await (await exercise(guestB,row.endpoint,'módulo desabilitado',403,'negative')).body?.cancel()
      }else assert.fail('Classificação sem caso: '+row.kind)
    }
    await (await exercise(owner,'GET /api/v1/platform-admin/overview','painel do titular global',200,'positive')).body?.cancel()
    const leadRoot='/api/v1/prospecting/intelligence'
    const manualId=randomUUID()
    const latest=new Date().toISOString().slice(0,10)
    const manual={id:manualId,criteria:{mode:'smart',niche:'Oficina',city:'Itu',state:'SP',service:'Integração',level:'quick',limit:5},
      lead:{name:'Oficina Beta Sintética',website:'https://empresa.example.com',score:100,
        evidence:[{kind:'request',url:'https://empresa.example.com/novidades',fact:'Solicitou uma integração em publicação sintética.',publishedOn:latest},
          {kind:'contact',url:'https://empresa.example.com/contato',fact:'Página de contato comercial publicada.'}]}}
    const response=await exercise(owner,'POST '+leadRoot+'/manual','registro manual com evidências',201,'positive',{data:manual})
    const {items:[lead]}=await response.json() as {items:{id:string;score:{value:number}}[]}
    assert.equal(lead.score.value,74)
    const selected={id:lead.id}
    await (await exercise(owner,'GET '+leadRoot+'/history','histórico autenticado',200,'positive')).body?.cancel()
    await (await exercise(owner,'GET '+leadRoot+'/history/:id','pesquisa da organização',200,'positive',{params:{id:manualId}})).body?.cancel()
    await (await exercise(owner,'PATCH '+leadRoot+'/results/:id/feedback','favorito no histórico',200,'positive',{params:selected,data:{decision:'favorite'}})).body?.cancel()
    const outreach=await exercise(owner,'POST '+leadRoot+'/results/:id/approach','rascunho baseado em evidência',200,'positive',{params:selected})
    assert.match((await outreach.json() as {email:string}).email,/publicação sintética/)
    const importEndpoint='POST '+leadRoot+'/import'
    const importData={data:{ids:[lead.id,lead.id]}}
    const firstImport=await exercise(owner,importEndpoint,'importação selecionada',201,'positive',importData)
    const imported=await firstImport.json() as {client_id:string;reused:boolean}[]
    assert.equal(imported.length,1)
    const replayImport=await exercise(owner,importEndpoint,'importação repetida',201,'positive',importData)
    assert.deepEqual(await replayImport.json(),[{id:lead.id,client_id:imported[0].client_id,reused:true}])
    const quoteContext=await exercise(owner,'GET '+leadRoot+'/results/:id/quote-context','origem e cliente para a calculadora',200,'positive',{params:selected})
    assert.equal((await quoteContext.json() as {client_id:string}).client_id,imported[0].client_id)
    const growth = '/api/v1/prospecting/growth'
    const opportunity = await exercise(owner,'POST /api/v1/crm/opportunities','oportunidade do cliente importado',201,'positive',
      {data:{client_id:imported[0].client_id,title:'Integração de oficina',amount:1200,expected_close:latest}})
    const opportunityId = (await opportunity.json() as {id:string}).id
    const filtered = await exercise(owner,'GET /api/v1/crm/opportunities','filtra a carteira pelo cliente selecionado',200,'positive',
      {query:'?clientId='+imported[0].client_id})
    assert.deepEqual((await filtered.json() as {items:{id:string}[]}).items.map(row=>row.id),[opportunityId])
    const absent = await exercise(owner,'GET /api/v1/crm/opportunities','cliente sem oportunidade não recebe outras carteiras',200,'positive',
      {query:'?clientId='+randomUUID()})
    assert.deepEqual((await absent.json() as {items:unknown[]}).items,[])
    const paramsGrowth = {id:opportunityId}
    const profileId = randomUUID()
    const profile = {id:profileId,kind:'profile',name:'Integrações para oficinas',revision:0,data:{niche:'Oficina',service:'Integração'}}
    const savedProfile=await (await exercise(owner,'POST '+growth+'/templates','perfil de prospecção salvo',200,'positive',{data:profile})).json()
    const retriedProfile=await (await exercise(owner,'POST '+growth+'/templates','repetição do perfil preserva revisão',200,'positive',{data:profile})).json()
    assert.deepEqual(retriedProfile,savedProfile)
    await (await exercise(owner,'GET '+growth+'/templates','biblioteca autorizada',200,'positive')).body?.cancel()
    await (await exercise(owner,'GET '+growth,'lista de prioridades',200,'positive')).body?.cancel()
    async function growthEvent(kind:string,data:object={},key=randomUUID(),status=200) {
      const res=await exercise(owner,'POST '+growth+'/opportunities/:id/events',kind,status,status===200?'positive':'negative',
        {params:paramsGrowth,data:{id:key,kind,data}})
      return await res.json() as {id:string;data:{body?:string}}
    }
    await growthEvent('configure',{profileId,leadId:lead.id})
    const detail = async () => (await (await exercise(owner,'GET '+growth+'/opportunities/:id','detalhe da oportunidade',200,'positive',
      {params:paramsGrowth})).json()) as { diagnosis:{explicit:unknown[]}; sequence:{status:string;dueAt:string|null}|null;blocked:boolean;stage:string;
        manual_priority:string|null;commercial_note:string|null;due_at:string|null;plan_state:string|null;reminder_id:string|null }
    assert.equal((await detail()).diagnosis.explicit.length,1)
    await growthEvent('set_priority',{priority:'high',note:'Validar escopo em reunião.',service:'Integração de sistemas'})
    assert.equal((await detail()).manual_priority,'high')
    assert.equal((await detail()).commercial_note,'Validar escopo em reunião.')
    const dueAt = new Date(Date.now()+48*60*60*1000).toISOString()
    const scheduleKey = randomUUID()
    const scheduled = await growthEvent('plan_schedule',{dueAt},scheduleKey)
    assert.deepEqual(await growthEvent('plan_schedule',{dueAt},scheduleKey),scheduled)
    assert.equal(new Date((await detail()).due_at!).toISOString(),dueAt)
    assert.ok((await detail()).reminder_id)
    const growthReminderId=(await detail()).reminder_id!
    await (await exercise(sameOrgOwner,'GET '+growth+'/opportunities/:id','outro proprietário da mesma organização não recebe dados privados',403,'negative',
      {params:paramsGrowth})).body?.cancel()
    const privateAgenda = await exercise(sameOrgOwner,'GET /api/v1/reminders','Agenda preserva o lembrete particular do titular',200,'positive')
    assert.ok(!(await privateAgenda.json() as {id:string}[]).some(row=>row.id===growthReminderId))
    const privateExport = await exercise(sameOrgOwner,'GET /api/v1/crm/export','exportação não inclui o lembrete particular do titular',200,'positive')
    assert.ok(!(await privateExport.json() as {data:{reminders:{id:string}[]}}).data.reminders.some(row=>row.id===growthReminderId))
    await (await exercise(owner,'POST /api/v1/reminders','Agenda rejeita vínculo Growth manual',400,'negative',
      {data:{title:'Vínculo reservado',due_at:dueAt,linked_type:'growth',linked_id:opportunityId}})).body?.cancel()
    await (await exercise(owner,'PATCH /api/v1/reminders/:id','Agenda preserva estado gerenciado pelo Growth',404,'negative',
      {params:{id:growthReminderId},data:{completed:true}})).body?.cancel()
    await (await exercise(owner,'DELETE /api/v1/reminders/:id','Agenda preserva lembrete gerenciado pelo Growth',404,'negative',
      {params:{id:growthReminderId}})).body?.cancel()
    await growthEvent('plan_complete')
    assert.equal((await detail()).due_at,null)
    assert.equal((await detail()).plan_state,'complete')
    await growthEvent('plan_dismiss')
    assert.equal((await detail()).plan_state,'dismissed')
    const generated=await growthEvent('generate',{document:'approach',tone:'observed'})
    assert.match(generated.data.body??'',/publicação sintética/)
    await growthEvent('generate',{document:'approach',tone:'direct',purpose:'follow_up',channel:'instagram'},randomUUID(),409)
    const edited=await growthEvent('save',{document:'approach',body:'Mensagem revista pela equipe de teste.',parent:generated.id})
    assert.match(edited.data.body??'',/revista/)
    await growthEvent('enroll')
    assert.equal((await detail()).sequence?.dueAt,null)
    const sendKey=randomUUID()
    const sentEvent=await growthEvent('sent',{channel:'email'},sendKey)
    assert.deepEqual(await growthEvent('sent',{channel:'email'},sendKey),sentEvent)
    const instagram=await growthEvent('generate',{document:'approach',tone:'direct',purpose:'follow_up',channel:'instagram'})
    assert.match(instagram.data.body??'',/Retomo meu contato/)
    assert.doesNotMatch(instagram.data.body??'',/WhatsApp|E-mail|Assunto/)
    assert.ok((await detail()).sequence?.dueAt)
    const reminder = async () => {
      const agenda=await exercise(owner,'GET /api/v1/reminders','lembrete da cadência na Agenda',200,'positive')
      return (await agenda.json() as {linkedType:string;linkedId:string;completed:boolean}[]).filter(row=>row.linkedType==='growth'&&row.linkedId===opportunityId)
    }
    assert.deepEqual((await reminder()).map(row=>row.completed),[false])
    await growthEvent('reply',{note:'Quer conversar sobre a integração.'})
    assert.equal((await detail()).sequence?.status,'review')
    assert.deepEqual((await reminder()).map(row=>row.completed),[true])
    await growthEvent('resume')
    await growthEvent('cancel')
    assert.equal((await detail()).sequence?.status,'cancelled')
    await growthEvent('enroll')
    await growthEvent('refused')
    await growthEvent('sent',{channel:'email'},randomUUID(),409)
    await growthEvent('no_contact')
    await growthEvent('enroll',{},randomUUID(),409)
    assert.equal((await detail()).blocked,true)
    assert.match((await growthEvent('generate',{document:'sales',objection:'Está muito caro'})).data.body??'',/Demonstração/)
    assert.match((await growthEvent('generate',{document:'magnet',model:'Mini auditoria de site',audience:'lead'})).data.body??'',/Pontos para investigar/)
    const ctx = await exercise(owner,'GET '+growth+'/opportunities/:id/quote-context','calculadora recebe o cliente e a evidência',200,'positive',{params:paramsGrowth})
    assert.equal((await ctx.json() as {client_id:string}).client_id,imported[0].client_id)
    const newGrowthQuote=await exercise(owner,'POST /api/v1/commercial/proposals','proposta vinculada ao Pipeline',201,'positive',
      {data:{clientId:imported[0].client_id,opportunityId,title:'Integração combinada',briefing:'Detalhar integrações após descoberta',model:defaultModel,quantities:{},commercial:{objective:'Integrar os sistemas.'}}})
    const {id:growthQuoteId}=await newGrowthQuote.json() as {id:string}
    assert.equal((await sql`SELECT opportunity_id FROM quote_proposals WHERE id=${growthQuoteId}`)[0].opportunity_id,opportunityId)
    const metricDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
    const metricPath='?from='+metricDay+'&to='+metricDay
    const growthMetrics = async () => (await (await exercise(owner,'GET '+growth+'/metrics','métricas de eventos registrados',200,'positive',{query:metricPath})).json()) as {
      rows:{opportunity_id:string;kinds:string[]}[];pending:number;summary:{contacted:number;sentProposals:number}
    }
    assert.deepEqual((await growthMetrics()).rows.find(row=>row.opportunity_id===opportunityId)?.kinds,['added','reply','sent'])
    assert.ok((await growthMetrics()).summary.contacted>=1)
    assert.equal((await growthMetrics()).summary.sentProposals,0)
    await (await exercise(owner,'PATCH /api/v1/crm/opportunities/:id','perda no Pipeline',200,'positive',{params:paramsGrowth,data:{stage:'lost'}})).body?.cancel()
    await (await exercise(owner,'PATCH /api/v1/crm/opportunities/:id','reabertura no Pipeline mantém histórico',200,'positive',{params:paramsGrowth,data:{stage:'qualification'}})).body?.cancel()
    assert.ok((await growthMetrics()).rows.find(row=>row.opportunity_id===opportunityId)?.kinds.includes('lost'))
    await sql`INSERT INTO saas_entitlement_overrides(organization_id,feature_key,decision,limit_quantity)
      VALUES(${ownerIds.organization_id},'growth.lead_magnets','grant',1)`
    await growthEvent('generate',{document:'magnet',model:'Automação',audience:'lead'},randomUUID(),429)
    await sql`UPDATE saas_entitlement_overrides SET decision='deny',limit_quantity=NULL WHERE organization_id=${ownerIds.organization_id} AND feature_key='growth.lead_magnets'`
    await growthEvent('generate',{document:'magnet',model:'Automação',audience:'lead'},randomUUID(),403)
    await sql`INSERT INTO saas_organization_plans(organization_id,plan_code,source) VALUES(${ordinaryOwner.organization_id},'pro','manual')`
    await sql`INSERT INTO saas_selective_flags(organization_id,feature_key,enabled) VALUES(${ordinaryOwner.organization_id},'growth.outreach',true)`
    await sql`INSERT INTO saas_entitlement_overrides(organization_id,feature_key,decision) VALUES(${ordinaryOwner.organization_id},'growth.outreach','grant')`
    await (await exercise(freeOwner,'GET '+growth+'/opportunities/:id','Growth seletivo exige titular global mesmo com concessão de organização',403,'negative',{params:paramsGrowth})).body?.cancel()
    await sql`UPDATE saas_feature_flags SET mode='enabled' WHERE feature_key='growth.outreach'`
    await (await exercise(freeOwner,'GET '+growth+'/opportunities/:id','organização Pro habilitada não acessa oportunidade de outra organização',404,'negative',{params:paramsGrowth})).body?.cancel()
    await sql`UPDATE saas_feature_flags SET mode='selective' WHERE feature_key='growth.outreach'`
    await sql`DELETE FROM saas_entitlement_overrides WHERE organization_id=${ordinaryOwner.organization_id} AND feature_key='growth.outreach'`
    await sql`DELETE FROM saas_selective_flags WHERE organization_id=${ordinaryOwner.organization_id} AND feature_key='growth.outreach'`
    await sql`DELETE FROM saas_organization_plans WHERE organization_id=${ordinaryOwner.organization_id}`
    await (await exercise(owner,'GET '+leadRoot+'/availability','disponibilidade do titular',200,'positive')).body?.cancel()
    await (await exercise(owner,'POST '+leadRoot+'/search','busca inteligente sem provedor',503,'negative',{data:{id:randomUUID(),...manual.criteria}})).body?.cancel()
    const local={id:randomUUID(),mode:'local',niche:'Oficina',city:'Itu',state:'SP',limit:1}
    process.env.ABELHA_LEADS_OVERPASS_ENABLED='true'
    const lookup=await exercise(owner,'POST '+leadRoot+'/search','busca local com fonte simulada',200,'positive',{data:local})
    const lookupResult=await lookup.json() as {status:string;items:{data:{source:string}}[]}
    assert.equal(lookupResult.status,'complete')
    assert.equal(lookupResult.items[0].data.source,'OpenStreetMap')
    const lookupRetry=await exercise(owner,'POST '+leadRoot+'/search','consulta repetida reutiliza o resultado',200,'positive',{data:local})
    assert.deepEqual(await lookupRetry.json(),lookupResult)
    const usage=(await pg.query('SELECT feature_key,quantity FROM saas_usage_counters WHERE feature_key LIKE \'prospecting.%\' ORDER BY feature_key')).rows
    assert.deepEqual(usage,[{feature_key:'prospecting.approach',quantity:1},{feature_key:'prospecting.external_query',quantity:1},{feature_key:'prospecting.local_search',quantity:1}])
    await pg.query("INSERT INTO saas_selective_flags SELECT $1,key,true FROM saas_features WHERE key LIKE 'prospecting.%'",[ordinaryOwner.organization_id])
    await pg.query("INSERT INTO saas_entitlement_overrides(organization_id,feature_key,decision) SELECT $1,key,'grant' FROM saas_features WHERE key LIKE 'prospecting.%' OR key='commercial.calculator'",[ordinaryOwner.organization_id])
    await (await exercise(freeOwner,'GET '+leadRoot+'/history/:id','titular habilitado de outra organização',404,'negative',{params:{id:manualId}})).body?.cancel()
    await (await exercise(freeOwner,importEndpoint,'importação cruzada entre organizações habilitadas',404,'negative',importData)).body?.cancel()
    await (await exercise(freeOwner,'GET '+leadRoot+'/results/:id/quote-context','orçamento exige lead da organização',404,'negative',{params:selected})).body?.cancel()
    await pg.query("UPDATE lead_provider_budget SET quantity=99,last_reserved_at=now()-interval '3 seconds' WHERE provider='overpass'")
    const concurrent = await Promise.all([1,2].map(at => exercise(freeOwner,'POST '+leadRoot+'/search',
      'consulta concorrente no último crédito disponível '+at,200,'positive',{data:{...local,id:randomUUID(),onlyContact:true}})))
    const outcomes = await Promise.all(concurrent.map(item=>item.json() as Promise<{status:string}>))
    assert.deepEqual(outcomes.map(item=>item.status).sort(),['failed','partial'])
    const [budget]=(await pg.query<{quantity:number}>('SELECT quantity FROM lead_provider_budget WHERE provider=\'overpass\'')).rows
    assert.equal(budget.quantity,100)
    const [otherUsage]=(await pg.query<{quantity:number}>("SELECT quantity FROM saas_usage_counters WHERE organization_id=$1 AND feature_key='prospecting.external_query'",[ordinaryOwner.organization_id])).rows
    assert.equal(otherUsage.quantity,1)
    delete process.env.ABELHA_LEADS_OVERPASS_ENABLED
    process.env.ABELHA_GEOAPIFY_API_KEY='geo-test-only'
    process.env.ABELHA_EXA_API_KEY='exa-test-only'
    const liveAvailability=await exercise(owner,'GET '+leadRoot+'/availability','modos liberados quando os provedores estão configurados',200,'positive')
    assert.deepEqual(await liveAvailability.json(),{local:true,localSource:'Geoapify e Exa',smart:true,approach:true})
    const smart=await exercise(owner,'POST '+leadRoot+'/search','busca inteligente e página original simuladas',200,'positive',
      {data:{...manual.criteria,niche:'Oficina',service:'Site institucional',id:randomUUID()}})
    const discovered=await smart.json() as {status:string;items:{data:{source:string;evidence:{kind:string}[]};score:{priority:string}}[]}
    assert.equal(discovered.status,'complete')
    assert.equal(discovered.items[0].data.source,'Geoapify')
    assert.deepEqual(discovered.items[0].data.evidence.map(row=>row.kind),['request','identity','identity'])
    assert.equal(discovered.items[0].score.priority,'promising')
    delete process.env.ABELHA_GEOAPIFY_API_KEY
    delete process.env.ABELHA_EXA_API_KEY
    await (await exercise(owner,'POST /api/v1/prospecting/leads/search','consulta legada retirada',410,'negative')).body?.cancel()
    await (await exercise(owner,'POST /api/v1/prospecting/leads/import','importação de dados brutos retirada',410,'negative')).body?.cancel()
    await (await exercise(freeOwner,'POST /api/v1/commercial/proposals','organização Free bloqueada',403,'negative')).body?.cancel()
    const orgStatus='PATCH /api/v1/platform-admin/organizations/:id/status'
    const params={id:ordinaryOwner.organization_id}
    const confirmation={confirmed:true,currentPassword:ownerPassword,reason:'Validação sintética de suspensão'}
    await (await exercise(owner,orgStatus,'titular suspende organização comum',200,'positive',{params,data:{...confirmation,active:false}})).body?.cancel()
    await (await exercise(freeOwner,'GET /api/v1/saas/access','sessão anterior durante suspensão',401,'negative')).body?.cancel()
    await (await exercise(owner,orgStatus,'titular reativa organização comum',200,'positive',{params,data:{...confirmation,active:true}})).body?.cancel()
    await (await exercise(freeOwner,'GET /api/v1/saas/access','sessão anterior continua revogada',401,'negative')).body?.cancel()
    await signIn(freeOwner,'other-owner@example.invalid',ownerPassword,'novo login da conta reativada')
    for(const row of all.filter(row=>row.kind==='public'&&row.route!=='/api/v1/account/register/config'))
      await (await exercise(anonymous,row.endpoint,'health sem sessão',200,'positive')).body?.cancel()
    for(const endpoint of ['POST /api/v1/account/register/code','POST /api/v1/account/register','POST /api/v1/account/password/reset/confirm'])
      await (await exercise(anonymous,endpoint,'token ausente ou inválido',400,'negative',{data:{email:'guest-a@example.invalid',token:'invalid'}})).body?.cancel()
    const recovery=await exercise(anonymous,'POST /api/v1/account/password/reset/request','resposta neutra para e-mail fictício',202,'positive',{data:{email:'unknown@example.invalid'}})
    assert.deepEqual(await recovery.json(),{accepted:true})
    await (await exercise(anonymous,'POST /api/v1/account/password/reset/request','e-mail inválido',400,'negative',{data:{email:'invalid'}})).body?.cancel()

    await (await exercise(owner,'GET /api/v1/account/invites','listagem do emissor',200,'positive')).body?.cancel()
    await (await exercise(owner,'GET /api/v1/member-modules/members','lista administrada pelo emissor',200,'positive')).body?.cancel()
    await (await exercise(owner,'POST /api/v1/account/invites','edição exclusiva dos convites próprios',201,'positive',{data:{email:'temporary@example.invalid'}})).body?.cancel()
    await (await exercise(owner,'POST /api/v1/account/invites/expire','revogação de convite pendente próprio',204,'positive',{data:{email:'temporary@example.invalid'}})).body?.cancel()

    const prefs='PATCH /api/v1/member-modules/me/preferences'
    const visibility=await exercise(guestA,prefs,'membro altera visibilidade própria',200,'positive',{data:{hidden:['projects']}})
    assert.deepEqual(await visibility.json(),{hidden:['projects']})
    await (await exercise(guestA,prefs,'tentativa de autoatribuir permissão rejeitada',400,'negative',{data:{hidden:[],projects:true}})).body?.cancel()
    const ownSettings=await exercise(guestA,'GET /api/v1/member-modules/me','membro A consulta preferências próprias',200,'positive')
    const otherSettings=await exercise(guestB,'GET /api/v1/member-modules/me','membro B consulta permissões próprias',200,'positive')
    assert.deepEqual((await ownSettings.json() as {hidden:string[]}).hidden,['projects'])
    assert.deepEqual((await otherSettings.json() as {hidden:string[]}).hidden,[])
    assert.match(ownSettings.headers.get('Cache-Control')??'',/no-store/)

    const card=await exercise(guestA,'POST /api/v1/personal/projects','criação na própria carteira',201,'positive',{data:{name:'Projeto privado sintético'}})
    const ownCard=(await card.json() as {id:string}).id
    const ownList=await exercise(guestA,'GET /api/v1/personal/projects','membro lista projetos próprios',200,'positive')
    assert.deepEqual((await ownList.json() as {id:string}[]).map(value=>value.id),[ownCard])
    const ownerList=await exercise(owner,'GET /api/v1/personal/projects','proprietário lista apenas projetos próprios',200,'positive')
    assert.deepEqual((await ownerList.json() as {id:string}[]).map(value=>value.id),[project.id])
    for(const endpoint of ['GET /api/v1/personal/projects/:id','PATCH /api/v1/personal/projects/:id','DELETE /api/v1/personal/projects/:id']){
      const probe=await exercise(owner,endpoint,'proprietário não lê/muta projeto de membro',404,'negative',
        {params:{id:ownCard},data:endpoint.startsWith('PATCH')?{status:'active',next_step:'Projeto não deve ser alterado'}:{confirmation_name:'Projeto privado sintético'}})
      await probe.body?.cancel()
    }
    const verifyCard=await exercise(guestA,'GET /api/v1/personal/projects','projeto se mantém após negativas de terceiros',200,'positive')
    assert.equal((await verifyCard.json() as {id:string}[]).some(item=>item.id===ownCard),true)
    await (await exercise(guestA,'POST /api/v1/personal/projects','campo de propriedade recusado',403,'negative',{data:{name:'Projeto fictício',organization_id:ownerIds.organization_id}})).body?.cancel()
    await (await exercise(owner,'GET /api/v1/personal/projects/:id','consulta do projeto próprio',200,'positive',{params:{id:project.id}})).body?.cancel()

    for(const endpoint of ['GET /api/v1/quote-models','GET /api/v1/personal/finance','GET /api/v1/personal/subscriptions'])
      await (await exercise(guestA,endpoint,'membro com módulo habilitado',200,'positive')).body?.cancel()
    await (await exercise(guestA,'POST /api/v1/quote-models/preview','cálculo de modelo próprio',200,'positive',{data:{model:defaultModel}})).body?.cancel()
    const model=await exercise(guestA,'POST /api/v1/quote-models','persistência do modelo próprio',201,'positive',{data:{model:defaultModel}})
    const modelId=(await model.json() as {id:string}).id
    await (await exercise(guestA,'PATCH /api/v1/quote-models/:id','edição do modelo privado',200,'positive',{params:{id:modelId},data:{model:defaultModel,revision:1}})).body?.cancel()
    await (await exercise(owner,'PATCH /api/v1/quote-models/:id','proprietário não altera modelo de convidado',404,'negative',{params:{id:modelId},data:{model:defaultModel,revision:2}})).body?.cancel()

    const cycleResponse=await exercise(guestA,'POST /api/v1/personal/finance/cycles','membro cria ciclo privado',201,'positive',
      {data:{name:'Ciclo sintético',starts_on:'2020-01-01',closes_on:'2020-01-31'}})
    const cycleId=(await cycleResponse.json() as {id:string}).id
    const invoice={cycle_id:cycleId,recorded_on:'2020-01-02',amount:15}
    await (await exercise(guestA,'POST /api/v1/personal/finance/entries','membro registra fatura própria',201,'positive',{data:invoice})).body?.cancel()
    await (await exercise(guestA,'POST /api/v1/personal/finance/plans','membro registra meta própria',200,'positive',
      {data:{month:'2020-01-01',income:1000,budget:500,savings_goal:150,saved:100}})).body?.cancel()
    await (await exercise(owner,'PATCH /api/v1/member-modules/members/:id','libera Finanças para verificar separação também com B autorizado',200,'positive',
      {data:{finance:true},params:{id:memberB.id}})).body?.cancel()
    const privateFinance=await exercise(guestB,'GET /api/v1/personal/finance','outro membro autorizado não recebe o ciclo de A',200,'positive')
    assert.deepEqual((await privateFinance.json() as {cycles:unknown[]}).cycles,[])
    await (await exercise(guestB,'POST /api/v1/personal/finance/entries','ciclo pertence a A mesmo com B habilitado',404,'negative',{data:invoice})).body?.cancel()
    const ownerFinance=await exercise(owner,'GET /api/v1/personal/finance','proprietário não recebe o ciclo privado de A',200,'positive')
    assert.deepEqual((await ownerFinance.json() as {cycles:unknown[]}).cycles,[])

    const subscription=await exercise(guestA,'POST /api/v1/personal/subscriptions','membro registra assinatura própria',201,'positive',
      {data:{name:'Serviço sintético',amount:15,frequency:'monthly',scope:'personal',due_on:'2020-02-03'}})
    const subscriptionId=(await subscription.json() as {id:string}).id
    await (await exercise(guestA,'PATCH /api/v1/personal/subscriptions/:id','membro atualiza assinatura própria',200,'positive',
      {params:{id:subscriptionId},data:{amount:20}})).body?.cancel()
    await (await exercise(guestA,'POST /api/v1/personal/subscriptions/:id/payments','registro local de pagamento da própria assinatura',201,'positive',
      {params:{id:subscriptionId},data:{paid_on:'2020-02-01',due_on:'2020-02-03'}})).body?.cancel()
    for(const endpoint of [
      'GET /api/v1/catalog','GET /api/v1/clients',
      'GET /api/v1/crm/contracts','GET /api/v1/crm/tasks','GET /api/v1/crm/opportunities','GET /api/v1/crm/search',
      'GET /api/v1/crm/notifications','GET /api/v1/crm/reports','GET /api/v1/crm/export',
      'GET /api/v1/finance/summary','GET /api/v1/finance/clients','GET /api/v1/finance/expenses','GET /api/v1/finance/receivables',
      'GET /api/v1/prospecting/leads/niches','GET /api/v1/prospecting/leads/candidates','GET /api/v1/prospecting/templates',
      'GET /api/v1/prospecting/drafts','GET /api/v1/reminders','GET /api/v1/personal/preferences','GET /api/v1/personal/notifications',
      'GET /api/v1/quote-models/proposals',
    ]){
      await (await exercise(owner,endpoint,'consulta autenticada do proprietário',200,'positive',{query:endpoint==='GET /api/v1/crm/search'?'?q=sintetico':undefined})).body?.cancel()
    }
    const appointment=await exercise(owner,'POST /api/v1/reminders','cria compromisso na agenda',201,'positive',{data:{title:'Compromisso sintético',due_at:'2026-12-01T12:00:00Z',linked_type:'project',linked_id:project.id}})
    const appointmentId=(await appointment.json() as {id:string}).id
    for(const completed of [true,false]){
      const updated=await exercise(owner,'PATCH /api/v1/reminders/:id',completed?'conclui compromisso vinculado':'reabre compromisso vinculado',200,'positive',{params:{id:appointmentId},data:{completed}})
      assert.equal((await updated.json() as {completed:boolean}).completed,completed)
      const agenda=await exercise(owner,'GET /api/v1/reminders','confirma persistência da conclusão na agenda',200,'positive')
      const reminders=await agenda.json() as Array<{id:string;completed:boolean}>
      assert.equal(reminders.find(item=>item.id===appointmentId)?.completed,completed)
    }

    const retainedToken={Authorization:'Bearer '+automationToken}
    await (await exercise(anonymous,'POST /api/v1/integrations/tick','automação financeira autorizada',200,'positive',{headers:retainedToken})).body?.cancel()
    await (await exercise(anonymous,'POST /api/v1/integrations/tick','credencial de relatórios revogada',401,'negative',{headers:{Authorization:'Bearer '+codexToken}})).body?.cancel()
    const retired: Array<[string,string,Record<string,string>?]> = [
      ['GET','/api/v1/conversations'],['GET','/api/v1/conversations/whatsapp/status'],['POST','/api/v1/conversations/whatsapp/pair'],
      ['GET','/api/v1/conversations/'+dummyId],['POST','/api/v1/conversations/'+dummyId+'/read'],['POST','/api/v1/messages'],['GET','/api/events'],
      ['POST','/webhooks/evolution',{'X-Evolution-Secret':evolutionSecret}],
      ['GET','/api/v1/integrations/codex/projects',{Authorization:'Bearer '+codexToken}],
      ['POST','/api/v1/integrations/codex/report',{Authorization:'Bearer '+codexToken}],
      ['POST','/api/v1/integrations/github',{'X-Hub-Signature-256':'sha256='+'a'.repeat(64)}],
      ['POST','/api/v1/integrations/projects/'+project.id+'/reports',retainedToken],
      ['POST','/api/v1/integrations/projects/'+ownCard+'/reports',retainedToken],
      ['POST','/api/v1/integrations/weekly-review',retainedToken],
      ['GET','/api/v1/integrations/prices/due',retainedToken],['POST','/api/v1/integrations/prices/'+dummyId+'/observations',retainedToken],
      ['GET','/api/v1/personal/prices'],['POST','/api/v1/personal/prices'],['PATCH','/api/v1/personal/prices/'+dummyId],
      ['GET','/api/v1/personal/reviews'],['POST','/api/v1/personal/reviews'],
      ['POST','/api/v1/personal/projects/'+project.id+'/reports'],['PATCH','/api/v1/personal/projects/'+project.id+'/links'],
    ]
    for (const [method,url,headers] of retired) {
      const response=await owner(url,{method,headers,...(method!=='GET'?{data:{}}:{})})
      assert.equal(response.status,404,method+' '+url)
      await response.body?.cancel()
    }

    const [contact]=(await sql`INSERT INTO clients(organization_id,name) VALUES(${ownerIds.organization_id},'Cliente sintético da proposta') RETURNING id`)
    const proposalResponse=await exercise(owner,'POST /api/v1/quote-models/proposals','snapshot de proposta própria',201,'positive',{data:{clientId:contact.id,title:'Proposta sintética',briefing:'Escopo sintético',model:defaultModel,quantities:{}}})
    const proposal=(await proposalResponse.json() as {id:string}).id
    await (await exercise(owner,'POST /api/v1/quote-models/proposals/:id/status','proposta própria enviada',200,'positive',{params:{id:proposal},data:{status:'sent'}})).body?.cancel()
    await (await exercise(owner,'POST /api/v1/quote-models/proposals/:id/approve','aprovação explícita da proposta',200,'positive',{params:{id:proposal},data:{confirmed:true}})).body?.cancel()
    for (const [method,suffix] of [['GET','prompt'],['GET','prompts'],['POST','prompts']]) {
      const response=await owner('/api/v1/quote-models/proposals/'+proposal+'/'+suffix,{method,...(method==='POST'?{data:{}}:{})})
      assert.equal(response.status,404);await response.body?.cancel()
    }
    const csrf=await guestA('/api/auth/csrf');const {csrfToken}=await csrf.json() as {csrfToken:string}
    const signOut=await guestA('/api/auth/signout',{method:'POST',data:new URLSearchParams({csrfToken,redirect:'false'})})
    assert.equal(signOut.status,200)
    auth.push({case:'POST /api/auth/signout · limpeza do cookie',status:signOut.status,verdict:'positive'})
    await (await exercise(guestA,'GET /api/v1/quote-models','cliente após logout',401,'negative')).body?.cancel()

    await pg.exec(readFileSync('src/db/migrations/20261206_private_beta.sql','utf8'))
    const betaA = browser(), betaB = browser()
    const testerA = await invite(betaA,'beta-a@example.invalid','Beta A')
    const registerConfig = 'GET /api/v1/account/register/config'
    const register = 'POST /api/v1/account/register'
    const issue = 'POST /api/v1/account/invites'
    const configDefault=await exercise(anonymous,registerConfig,'OTP exigido por padrão',200,'positive')
    assert.deepEqual(await configDefault.json(),{otpRequired:true})
    assert.match(configDefault.headers.get('cache-control')??'',/no-store/)
    const betaEmail='beta-b@example.invalid'
    async function issueFor(email:string,issuer=owner){
      const response=await exercise(issuer,issue,'emissão sintética para cadastro',201,'positive',{data:{email}})
      return (await response.json() as {token:string}).token
    }
    const betaToken=await issueFor(betaEmail)
    const payload={token:betaToken,email:betaEmail,name:'Beta B',password:memberPassword,otpRequired:false,role:'owner',emailVerified:true}
    const mailBefore=resendCalls
    await exercise(anonymous,register,'parâmetro do cliente não desabilita OTP',400,'negative',{data:payload})
    process.env.ABELHA_INVITE_OTP_REQUIRED='false'
    const configBeta=await exercise(anonymous,registerConfig,'modo direto publicado pelo backend',200,'positive')
    assert.deepEqual(await configBeta.json(),{otpRequired:false})
    await exercise(anonymous,'POST /api/v1/account/register/code','envio indisponível no modo direto',409,'negative',{data:payload})
    await exercise(anonymous,register,'cadastro público indisponível',400,'negative',{data:{...payload,token:undefined}})
    await exercise(anonymous,register,'endereço divergente do convite',400,'negative',{data:{...payload,email:'different@example.invalid'}})
    await exercise(anonymous,register,'requisitos de senha preservados',400,'negative',{data:{...payload,password:'curta'}})
    for (const scenario of ['expired','revoked','duplicate','ordinary'] as const) {
      const email=scenario+'-direct@example.invalid'
      const token=await issueFor(email,scenario==='ordinary'?freeOwner:owner)
      if(scenario==='expired')await sql`UPDATE account_invites SET expires_at=now()-interval '1 second' WHERE email=${email}`
      if(scenario==='revoked')await exercise(owner,'POST /api/v1/account/invites/expire','revogação de convite Beta',204,'positive',{data:{email}})
      if(scenario==='duplicate')await sql`INSERT INTO users(organization_id,name,email,account_role,password_hash) VALUES(${ownerIds.organization_id},'Conta preexistente',upper(${email}),'member','original-hash')`
      await exercise(anonymous,register,'recusa convite '+scenario,400,'negative',{data:{...payload,email,token}})
      const [inviteState]:{redeemed_at:Date|null}[]=await sql<{redeemed_at:Date|null}[]>`SELECT redeemed_at FROM account_invites WHERE email=${email}`
      assert.equal(inviteState.redeemed_at,null)
      if(scenario==='duplicate'){
        const [existing]:{password_hash:string}[]=await sql<{password_hash:string}[]>`SELECT password_hash FROM users WHERE lower(email)=${email}`
        assert.equal(existing.password_hash,'original-hash')
      }
    }
    const accountStatus='PATCH /api/v1/platform-admin/users/:id/status'
    const [orgsBefore]=await sql`SELECT count(*)::int AS total FROM organizations`
    const responses=await Promise.all([anonymous,browser()].map(request=>request(rowPath(register),{method:'POST',data:payload})))
    assert.deepEqual(responses.map(response=>response.status).sort(),[201,400])
    for (const response of responses){
      expectation(register,'consumo concorrente',response.status,response.status,response.status===201?'positive':'negative')
      if(response.status===201)assert.deepEqual(await response.json(),{created:true,emailVerified:false})
      else await response.body?.cancel()
    }
    await exercise(anonymous,register,'convite consumido não pode ser reutilizado',400,'negative',{data:payload})
    const [betaAccount]=await sql`SELECT u.account_role,u.beta_tester,u.email_verified_at,i.redeemed_user_id=u.id AS linked,i.signup_code_hash
      FROM users u JOIN account_invites i ON i.email=u.email WHERE u.email=${betaEmail}`
    assert.deepEqual(betaAccount,{account_role:'member',beta_tester:true,email_verified_at:null,linked:true,signup_code_hash:null})
    const [orgsAfter]=await sql`SELECT count(*)::int AS total FROM organizations`
    assert.equal(orgsAfter.total,orgsBefore.total+1)
    for (let attempt=0;attempt<3;attempt++)await exercise(anonymous,register,'tentativa limitada por convite',400,'negative',{data:payload})
    await exercise(anonymous,register,'limite compartilhado de resgate atingido',429,'negative',{data:payload})
    await exercise(anonymous,'POST /api/v1/account/password/reset/request','resposta neutra para Beta sem e-mail verificado',202,'positive',{data:{email:betaEmail}})
    assert.equal(resendCalls,mailBefore)
    process.env.ABELHA_INVITE_OTP_REQUIRED='true'
    const testerB = await signIn(betaB,betaEmail,memberPassword,'Beta B após reativação do OTP')
    assert.equal(testerA.betaTester,true)
    assert.equal(testerB.betaTester,true)
    assert.equal(new Set([testerA.organizationId,testerB.organizationId,ownerIds.organization_id]).size,3)
    assert.equal((await signIn(guestA,'guest-a@example.invalid',memberPassword,'convite legado preservado')).betaTester,undefined)
    const betaAccess = await (await exercise(betaA,'GET /api/v1/saas/access','matriz efetiva da beta',200,'positive')).json() as {
      platformAdmin:boolean; betaTester:boolean; plan:{billingExempt:boolean}; features:Record<string,{allowed:boolean}>
    }
    assert.equal(betaAccess.platformAdmin,false)
    assert.equal(betaAccess.betaTester,true)
    assert.equal(betaAccess.plan.billingExempt,true)
    assert.deepEqual(Object.keys(betaAccess.features).filter(key=>betaAccess.features[key].allowed).sort(),[
      'beta.agenda','beta.dashboard','beta.finance','beta.personal_finance','beta.subscriptions','commercial.calculator',
      'commercial.contracts','commercial.project_conversion','commercial.proposals','crm.basic','projects.basic','tasks.basic',
    ])
    for (const endpoint of [
      'GET /api/v1/crm/overview','GET /api/v1/clients','GET /api/v1/quote-models',
      'GET /api/v1/commercial/proposals','GET /api/v1/crm/contracts','GET /api/v1/personal/projects',
      'GET /api/v1/crm/tasks','GET /api/v1/reminders','GET /api/v1/finance/summary',
      'GET /api/v1/personal/finance','GET /api/v1/personal/finance/reminder','GET /api/v1/personal/subscriptions',
    ]) {
      await (await exercise(betaA,endpoint,'módulo habilitado para Beta A',200,'positive')).body?.cancel()
      await (await exercise(betaB,endpoint,'módulo habilitado para Beta B',200,'positive')).body?.cancel()
    }
    for (const row of all.filter(r=>r.route.startsWith('/api/v1/prospecting') || r.kind==='platformAdmin')) {
      await (await exercise(betaA,row.endpoint,'rota restrita ao Beta',403,'negative')).body?.cancel()
    }
    for (const endpoint of [
      'GET /api/v1/crm/opportunities','GET /api/v1/crm/reports',
      'POST /api/v1/account/invites','PATCH /api/v1/member-modules/members/:id',
    ]) await (await exercise(betaA,endpoint,'rota ou concessão restrita ao Beta',403,'negative',{params:{id:testerA.id}})).body?.cancel()

    for (const [method,url,headers] of retired) {
      const response=await betaA(url,{method,headers,...(method!=='GET'?{data:{}}:{})})
      assert.ok([403,404].includes(response.status),method+' '+url)
      await response.body?.cancel()
    }
    const aClient = await (await exercise(betaA,'POST /api/v1/clients','cliente na carteira Beta A',201,'positive',{
      data:{name:'Cliente teste Beta A',organization_id:ownerIds.organization_id,user_id:testerB.id},
    })).json() as {id:string;organizationId:string}
    assert.equal(aClient.organizationId,testerA.organizationId)
    const day = businessDay()
    const future = new Date(day + 'T00:00:00Z')
    future.setUTCDate(future.getUTCDate() + 7)
    const nextWeek = future.toISOString().slice(0, 10)
    const standaloneInput = {description:'Entrada sintética',amount:'18.27',category:'services',dueDate:day,status:'open'}
    const postIncome = 'POST /api/v1/finance/income'
    const incomePath = 'PATCH /api/v1/finance/income/:id'
    const paymentPath = 'PATCH /api/v1/finance/receivables/:receivableId'
    const recurrencePath = 'PATCH /api/v1/finance/recurrences/:id'
    const listIncome = 'GET /api/v1/finance/receivables'
    const summaryPath = 'GET /api/v1/finance/summary'
    const unlinked = await (await exercise(betaA,postIncome,'Beta cria entrada avulsa sem contrato ou cliente',201,'positive',{data:standaloneInput})).json() as {
      id:string; clientId:null; contractId:null; amount:number; origin:string
    }
    assert.deepEqual([unlinked.clientId,unlinked.contractId,unlinked.amount,unlinked.origin],[null,null,18.27,'standalone'])
    await (await exercise(betaA,postIncome,'rejeita valor com fração de centavo',400,'negative',{data:{...standaloneInput,amount:'18.271'}})).body?.cancel()
    await (await exercise(betaA,postIncome,'rejeita data civil inválida',400,'negative',{data:{...standaloneInput,dueDate:'2026-02-29'}})).body?.cancel()
    await (await exercise(betaB,postIncome,'rejeita cliente de outro tenant',404,'negative',{data:{...standaloneInput,clientId:aClient.id}})).body?.cancel()
    await (await exercise(betaB,incomePath,'não edita entrada de outro tenant',404,'negative',{params:{id:unlinked.id},data:standaloneInput})).body?.cancel()
    const linked = await (await exercise(betaA,postIncome,'Beta cria entrada vinculada a cliente',201,'positive',{
      data:{...standaloneInput,clientId:aClient.id,status:'paid',paidAt:day},
    })).json() as {id:string;clientId:string}
    assert.equal(linked.clientId,aClient.id)
    const statement = await (await exercise(betaA,'GET /api/v1/finance/clients/:clientId','extrato inclui entrada vinculada',200,'positive',{
      params:{clientId:aClient.id},
    })).json() as {paidAmount:number;activeMrr:number;receivables:{id:string}[]}
    assert.equal(statement.paidAmount,18.27)
    assert.equal(statement.activeMrr,0)
    assert.equal(statement.receivables[0].id,linked.id)
    const picker = await (await exercise(betaA,'GET /api/v1/finance/income-clients','seletor de clientes da própria organização',200,'positive')).json()
    assert.deepEqual(picker,[{id:aClient.id,name:'Cliente teste Beta A'}])
    await (await exercise(betaA,incomePath,'atualiza entrada avulsa',200,'positive',{params:{id:unlinked.id},data:{...standaloneInput,amount:'20.31'}})).body?.cancel()
    const betaOtherEntries = await (await exercise(betaB,listIncome,'filtragem não alcança outra organização',200,'negative',{
      query:'?origin=standalone&clientId='+aClient.id+'&page=1',
    })).json()
    assert.deepEqual(betaOtherEntries,[])
    const unlinkedEntries = await (await exercise(betaA,listIncome,'filtra entrada avulsa sem cliente por período, categoria e status',200,'positive',{
      query:'?origin=standalone&clientId=none&category=services&status=open&page=1&from='+day+'&to='+day,
    })).json() as {id:string}[]
    assert.deepEqual(unlinkedEntries.map(entry=>entry.id),[unlinked.id])
    await (await exercise(betaA,'DELETE /api/v1/finance/income/:id','cancela receita avulsa sem apagar o registro',204,'positive',{
      params:{id:unlinked.id},
    })).body?.cancel()

    const ruleInput = {description:'Mensalidade sintética',amount:'600.01',category:'subscriptions',clientId:aClient.id,frequency:'monthly',firstDueDate:day}
    const rule = await (await exercise(betaA,'POST /api/v1/finance/recurrences','Beta cria recorrência e gera cobranças',201,'positive',{data:ruleInput})).json() as {id:string}
    const otherRules = await (await exercise(betaB,'GET /api/v1/finance/recurrences','recorrência inacessível em outro tenant',200,'negative')).json()
    assert.deepEqual(otherRules,[])
    const sameRules = await (await exercise(betaA,'GET /api/v1/finance/recurrences','recorrência persistida na própria carteira',200,'positive')).json() as {id:string}[]
    assert.deepEqual(sameRules.map(value=>value.id),[rule.id])
    await (await exercise(betaB,recurrencePath,'não altera recorrência de outro tenant',404,'negative',{params:{id:rule.id},data:{action:'cancel'}})).body?.cancel()
    const [occurrence] = await (await exercise(betaA,listIncome,'primeira cobrança materializada',200,'positive',{
      query:'?origin=recurring&from='+day+'&to='+day,
    })).json() as {id:string;recurrenceId:string}[]
    assert.equal(occurrence.recurrenceId,rule.id)
    await (await exercise(betaA,paymentPath,'confirma ocorrência individual',200,'positive',{params:{receivableId:occurrence.id},data:{status:'paid',paidAt:day}})).body?.cancel()
    await (await exercise(betaA,paymentPath,'reabre ocorrência individual',200,'positive',{params:{receivableId:occurrence.id},data:{status:'open'}})).body?.cancel()
    await (await exercise(betaA,paymentPath,'confirma novamente ocorrência individual',200,'positive',{params:{receivableId:occurrence.id},data:{status:'paid',paidAt:day}})).body?.cancel()
    await (await exercise(betaA,recurrencePath,'recusa mudar calendário de vencimento já recebido',409,'negative',{
      params:{id:rule.id},data:{...ruleInput,firstDueDate:nextWeek,action:'edit'},
    })).body?.cancel()
    await (await exercise(betaA,recurrencePath,'edita apenas ocorrências futuras em aberto',200,'positive',{
      params:{id:rule.id},data:{...ruleInput,amount:'615.02',action:'edit'},
    })).body?.cancel()
    const revised = await (await exercise(betaA,listIncome,'mantém valor confirmado e atualiza previsões',200,'positive',{
      query:'?origin=recurring&page=1',
    })).json() as {id:string;amount:number;status:string}[]
    assert.equal(revised.find(row=>row.id===occurrence.id)?.amount,600.01)
    assert.ok(revised.some(row=>row.status==='open'&&row.amount===615.02))
    const readSummary = async (expectedMrr:number) => {
      const summary = await (await exercise(betaA,summaryPath,'MRR e recebidos conciliam com as origens',200,'positive')).json() as {
        activeMrr:number;receivedMonth:number;projectedTotal:number;openAmount:number
      }
      assert.equal(summary.activeMrr,expectedMrr)
      assert.equal(summary.receivedMonth,618.28)
      return summary
    }
    await readSummary(615.02)
    for (const action of ['pause','resume','cancel']) {
      await (await exercise(betaA,recurrencePath,'transição '+action+' preserva recebidos',200,'positive',{
        params:{id:rule.id},data:{action},
      })).body?.cancel()
      const summary = await readSummary(action === 'resume' ? 615.02 : 0)
      if(action !== 'resume') {
        assert.equal(summary.projectedTotal,618.28)
        assert.equal(summary.openAmount,0)
      }
    }
    const reportBefore=await (await exercise(owner,'GET /api/v1/crm/reports','relatório antes de nova entrada',200,'positive',{
      query:'?from='+day+'&to='+day,
    })).json() as {received:number}
    const reportIncome=await (await exercise(owner,postIncome,'proprietário registra entrada recebida',201,'positive',{
      data:{...standaloneInput,status:'paid',paidAt:day},
    })).json() as {id:string}
    const reportAfter=await (await exercise(owner,'GET /api/v1/crm/reports','receita avulsa aparece no relatório',200,'positive',{
      query:'?from='+day+'&to='+day,
    })).json() as {received:number}
    assert.equal(Math.round((reportAfter.received-reportBefore.received)*100),1827)
    const exportResponse=await exercise(owner,'GET /api/v1/crm/export','CSV inclui entrada avulsa e categoria',200,'positive',{
      query:'?format=csv&table=receivables',
    })
    assert.match(await exportResponse.text(),new RegExp(reportIncome.id+'.+"standalone".+"services"'))
    const aSearch=await (await exercise(betaA,'GET /api/v1/crm/search','busca na carteira Beta A',200,'positive',{
      query:'?q=Cliente%20teste%20Beta%20A',
    })).json() as {id:string}[]
    assert.deepEqual(aSearch.map(item=>item.id),[aClient.id])
    const bSearch=await (await exercise(betaB,'GET /api/v1/crm/search','busca ignora a carteira Beta A',200,'negative',{
      query:'?q=Cliente%20teste%20Beta%20A',
    })).json()
    assert.deepEqual(bSearch,[])
    await (await exercise(betaA,'GET /api/v1/crm/export','CSV de oportunidades depende do Pipeline',403,'negative',{
      query:'?format=csv&table=opportunities',
    })).body?.cancel()
    const snapshot=await (await exercise(betaB,'GET /api/v1/crm/export','exportação da carteira Beta B',200,'positive')).json() as {
      organization_id:string;data:Record<string,unknown>
    }
    assert.equal(snapshot.organization_id,testerB.organizationId)
    assert.deepEqual(snapshot.data.clients,[])
    for(const table of ['opportunities','messages','conversations'])assert.equal(Object.hasOwn(snapshot.data,table),false)
    for (const [actor, id] of [[betaB,aClient.id],[owner,aClient.id],[betaA,contact.id]] as const) {
      await (await exercise(actor,'GET /api/v1/clients/:id','carteira alheia',404,'negative',{params:{id}})).body?.cancel()
      await (await exercise(actor,'PATCH /api/v1/clients/:id','alteração em carteira alheia',404,'negative',{params:{id},data:{name:'Nome sintético'}})).body?.cancel()
    }
    const aProject = await (await exercise(betaA,'POST /api/v1/personal/projects','projeto na carteira Beta A',201,'positive',{
      data:{name:'Projeto Beta A',organizationId:testerB.organizationId},
    })).json() as {id:string}
    await (await exercise(betaB,'GET /api/v1/personal/projects/:id','projeto de outro Beta',404,'negative',{params:{id:aProject.id}})).body?.cancel()
    await (await exercise(betaA,'GET /api/v1/personal/projects/:id','projeto do Owner',404,'negative',{params:{id:project.id}})).body?.cancel()
    const betaDraft = await (await exercise(betaA,'POST /api/v1/commercial/proposals','proposta da Beta A',201,'positive',{
      data:{clientId:aClient.id,title:'Proposta Beta',briefing:'Escopo sintético',model:defaultModel,quantities:{},
        commercial:{serviceTypes:['site'],optionalItems:[],payment:{downPaymentCents:0,installments:1}}},
    })).json() as {id:string}
    await (await exercise(betaB,'DELETE /api/v1/commercial/proposals/:id','proposta de outro Beta',404,'negative',{params:{id:betaDraft.id}})).body?.cancel()
    await (await exercise(betaB,'POST /api/v1/commercial/proposals/:id/archive','arquivamento de outro Beta',404,'negative',{params:{id:betaDraft.id}})).body?.cancel()
    await (await exercise(betaA,'DELETE /api/v1/commercial/proposals/:id','exclui rascunho próprio',200,'positive',{params:{id:betaDraft.id}})).body?.cancel()
    await (await exercise(betaA,'DELETE /api/v1/clients/:id','preserva cliente com histórico vinculado',409,'negative',{params:{id:aClient.id}})).body?.cancel()
    await (await exercise(betaB,'POST /api/v1/reminders','compromisso não vincula cliente de outra carteira',404,'negative',{
      data:{linked_type:'client',linked_id:aClient.id,title:'Compromisso Beta',due_at:'2026-12-06T12:00:00Z'},
    })).body?.cancel()

    const entitlement = 'PATCH /api/v1/platform-admin/organizations/:id/features/:key'
    const permission = async (key:string, decision:string) =>
      (await exercise(owner,entitlement,'Admin atualiza matriz da carteira Beta',200,'positive',{
        params:{id:testerA.organizationId,key},data:{...confirmation,decision,expiresAt:null,limit:null,reason:'Validação sintética do acesso Beta'},
      })).body?.cancel()
    await permission('beta.pipeline','allow')
    await (await exercise(betaA,'GET /api/v1/crm/opportunities','Pipeline concedido pelo Admin',200,'positive')).body?.cancel()
    await (await exercise(betaB,'GET /api/v1/crm/opportunities','concessão individual não chega à Beta B',403,'negative')).body?.cancel()
    await permission('beta.pipeline','inherit')
    await (await exercise(betaA,'GET /api/v1/crm/opportunities','Pipeline revogado na mesma sessão',403,'negative')).body?.cancel()
    await permission('beta.finance','deny')
    await (await exercise(betaA,'GET /api/v1/finance/recurrences','recorrências revogadas na mesma sessão',403,'negative')).body?.cancel()
    await (await exercise(betaA,postIncome,'registro avulso revogado na mesma sessão',403,'negative',{data:standaloneInput})).body?.cancel()
    await (await exercise(betaB,'GET /api/v1/finance/recurrences','revogação da Beta A não altera a Beta B',200,'positive')).body?.cancel()
    await permission('beta.finance','inherit')
    await permission('beta.personal_finance','deny')
    await (await exercise(betaA,'GET /api/v1/personal/finance','finanças pessoais revogadas na mesma sessão',403,'negative')).body?.cancel()
    const [subscriptionNotice]=await sql`INSERT INTO personal_notifications(organization_id,user_id,event_key,title,detail,url)
      VALUES(${testerA.organizationId},${testerA.id},'subscription:synthetic','Aviso de assinatura','','/') RETURNING id`
    const [financeNotice]=await sql`INSERT INTO personal_notifications(organization_id,user_id,event_key,title,detail,url)
      VALUES(${testerA.organizationId},${testerA.id},'budget:synthetic','Aviso de fatura','','/') RETURNING id`
    const notices=await (await exercise(betaA,'GET /api/v1/personal/notifications','conserva avisos da assinatura',200,'positive')).json() as {id:string}[]
    assert.deepEqual(notices.map(notice=>notice.id),[subscriptionNotice.id])
    await (await exercise(betaA,'PATCH /api/v1/personal/notifications/:id','aviso financeiro revogado',404,'negative',{
      params:{id:financeNotice.id},data:{read:true},
    })).body?.cancel()

    assert.equal(checks.size,all.length)
    const updateBetaB = (active:boolean) => exercise(owner,accountStatus,active?'Admin desbloqueia Beta B':'Admin bloqueia Beta B',200,'positive',{
      params:{id:testerB.id},data:{...confirmation,active}
    })
    await (await updateBetaB(false)).body?.cancel()
    await (await exercise(betaB,'GET /api/v1/saas/access','sessão da Beta B bloqueada',401,'negative')).body?.cancel()
    await (await updateBetaB(true)).body?.cancel()
    await (await exercise(betaB,'GET /api/v1/saas/access','desbloqueio não restaura a sessão antiga',401,'negative')).body?.cancel()
    await signIn(betaB,betaEmail,memberPassword,'novo login da Beta B após desbloqueio')
    const betaCsrf=await (await betaB('/api/auth/csrf')).json() as {csrfToken:string}
    const betaSignOut=await betaB('/api/auth/signout',{method:'POST',data:new URLSearchParams({csrfToken:betaCsrf.csrfToken,redirect:'false'})})
    assert.equal(betaSignOut.status,200)
    auth.push({case:'POST /api/auth/signout · Beta B',status:betaSignOut.status,verdict:'positive'})
    await (await exercise(betaB,'GET /api/v1/saas/access','Beta B sem sessão após logout',401,'negative')).body?.cancel()

    assert.equal(sourceFingerprint(),sourceDigest,'O código de autorização mudou durante a execução; gere um novo recibo.')
    const routes=all.map(row=>({endpoint:row.endpoint,checks:checks.get(row.endpoint)}))
    if(process.env.ABELHA_WRITE_LOCAL_ACCESS_RECEIPT==='1')
      writeFileSync(receiptPath,JSON.stringify({version:1,sourceDigest,environment:'Express real / Auth.js / PGlite descartável em loopback / e-mail sintético',auth,routes},null,2)+'\n')
    t.diagnostic(`${routes.length}/${all.length} rotas, ${routes.reduce((sum,row)=>sum+(row.checks?.length??0),0)} asserções HTTP de autorização`)
  }finally{
    if(server){server.closeAllConnections();await new Promise<void>(resolve=>server!.close(()=>resolve()))}
    if(savedModule)require.cache[dbPath]=savedModule;else delete require.cache[dbPath]
    await sql?.end({timeout:2})
    await wire?.stop()
    await pg?.close()
    await bootstrap.close()
  }
})
