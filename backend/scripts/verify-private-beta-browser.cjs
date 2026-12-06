// Build both workspaces first. All HTTP, identities, and data stay on loopback.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const { readFile } = require('node:fs/promises')
const net = require('node:net')
const path = require('node:path')
const { Module } = require('node:module')
const express = require('express')
const postgres = require('postgres')
const bcrypt = require('bcryptjs')
const { PGlite } = require('@electric-sql/pglite')
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket')
const { chromium } = require(process.env.ABELHA_PLAYWRIGHT_MODULE || 'playwright')
require('./isolated-test-env.cjs')

const database = path.join(__dirname,'../src/db')
const frontend = path.join(__dirname,'../../frontend/dist')
const password = 'synthetic private beta browser password'
const commercial = '/api/v1/commercial'

async function run() {
  const base = new PGlite()
  let pg, wire, sql, server, browser, port, dbPort
  try {
    await base.exec('CREATE DATABASE abelha_homologacao')
    pg = new PGlite({database:'abelha_homologacao',loadDataDir:await base.dumpDataDir()})
    await pg.exec(await readFile(path.join(database,'homologation/bootstrap-empty.sql'),'utf8'))
    const hash = await bcrypt.hash(password,4)
    const insertUser = async (email, name, role, beta) => (await pg.query(`
      WITH org AS (INSERT INTO organizations(name) VALUES($1) RETURNING id)
      INSERT INTO users(organization_id,name,email,password_hash${role?',account_role,beta_tester':''})
      SELECT id,$1,$2,$3${role?",$4,$5":''} FROM org RETURNING id,organization_id
    `,role?[name,email,hash,role,beta]:[name,email,hash])).rows[0]
    const owner = await insertUser('owner@example.invalid','Titular sintético')
    const migrations = [
      '20261125_account_invites','20261125_password_reset','20261125_quote_models','20261125_signup_email',
      '20261126_member_modules','20261126_quote_proposals','20261127_managed_accounts','20261127_project_pipeline',
      '20261127_quote_proposal_decisions','20261128_auth_rate_buckets','20261129_quote_proposal_workflow',
      '20261130_commercial_flow','20261130_saas_foundation','20261206_private_beta',
    ]
    for (const migration of migrations) await pg.exec(await readFile(path.join(database,'migrations',migration+'.sql'),'utf8'))
    await pg.query('INSERT INTO saas_platform_owner(organization_id,user_id) VALUES($1,$2)',[owner.organization_id,owner.id])
    await insertUser('beta@example.invalid','Beta sintético','member',true)
    wire = new PGLiteSocketServer({db:pg,host:'127.0.0.1',port:0})
    await wire.start()
    dbPort = Number(wire.getServerConn().split(':').at(-1))
    const url = 'postgres://synthetic:synthetic@'+wire.getServerConn()+'/postgres'
    for (const name of Object.keys(process.env)) {
      if (/^(ABELHA_|AUTH_|VAPID_|EVOLUTION_|GITHUB_WEBHOOK|PRICE_|FRONTEND_URL)/.test(name) &&
          !['ABELHA_PLAYWRIGHT_MODULE','ABELHA_BROWSER_EXECUTABLE'].includes(name)) delete process.env[name]
    }
    Object.assign(process.env,{NODE_ENV:'test',PORT:'0',DATABASE_URL:url,ABELHA_REQUIRE_LOGIN:'true',
      AUTH_SECRET:randomUUID()+randomUUID(),ABELHA_COMMERCIAL_LINK_SECRET:randomUUID()+randomUUID()})
    sql = postgres(url,{ssl:false,max:1})
    const dbPath = require.resolve('../dist/db')
    const shim = new Module(dbPath)
    shim.filename=dbPath;shim.loaded=true;shim.exports={db:sql};require.cache[dbPath]=shim
    const listen = express.application.listen
    express.application.listen = function (...args) {
      assert.deepEqual(args.slice(0,2),[0,'127.0.0.1'])
      this.use(express.static(frontend))
      this.get('*',(req,res)=>req.path.startsWith('/api/')?res.sendStatus(404):res.sendFile(path.join(frontend,'index.html')))
      server = Reflect.apply(listen,this,args)
      return server
    }
    try { require('../dist/app') } finally { express.application.listen=listen }
    if (!server.listening) await once(server,'listening')
    port=server.address().port
    const origin='http://127.0.0.1:'+port
    Object.assign(process.env,{AUTH_URL:origin,FRONTEND_URL:origin})
    require('../dist/auth.config').authConfig.logger={error(){},warn(){},debug(){}}
    browser = await chromium.launch({headless:true,executablePath:process.env.ABELHA_BROWSER_EXECUTABLE})
    const errors=[]
    async function pageFor(email, width) {
      const context=await browser.newContext({viewport:{width,height:880},colorScheme:'dark',timezoneId:'America/Sao_Paulo',serviceWorkers:'block'})
      await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort())
      const page=await context.newPage()
      page.on('pageerror',error=>errors.push(error.message))
      page.setDefaultTimeout(15000)
      await page.goto(origin+'/login')
      await page.getByLabel('Email',{exact:true}).fill(email)
      await page.getByLabel('Senha',{exact:true}).fill(password)
      await page.getByRole('button',{name:'Entrar',exact:true}).click()
      await page.waitForURL(origin+'/')
      return page
    }
    async function write(page, endpoint, data, method='POST') {
      const res=await page.request.fetch(origin+endpoint,{method,data,headers:{'X-Abelha-Client':'web'}})
      assert.ok(res.ok(),method+' '+endpoint+' '+res.status())
      return res.json()
    }
    const ownerPage=await pageFor('owner@example.invalid',1440)
    await ownerPage.goto(origin+'/admin?section=users')
    await ownerPage.getByRole('heading',{name:'Usuários',exact:true}).waitFor()
    await ownerPage.getByText('Beta Tester',{exact:true}).waitFor()

    const page=await pageFor('beta@example.invalid',1440)
    await page.getByRole('heading',{name:'Bom ter você por aqui, Beta.'}).waitFor()
    const nav=page.getByRole('navigation',{name:'Navegação principal'})
    for(const label of ['Clientes','Agenda','Financeiro','Entregas','Propostas','Calculadora']) {
      await nav.getByRole('button',{name:label,exact:true}).waitFor()
    }
    assert.equal(await nav.getByText(/Pipeline|Growth|Buscar leads|Conversas|Relatórios/).count(),0)
    assert.equal(await page.getByRole('button',{name:'Meu plano'}).count(),0)
    for(const route of ['/?view=pipeline','/?view=leads','/?space=personal&view=personal-prices','/admin']) {
      await page.goto(origin+route)
      await page.getByRole('heading',{name:'Acesso restrito'}).waitFor()
    }

    const client=await write(page,'/api/v1/clients',{name:'Cliente sintético'})
    const draftInput={clientId:client.id,title:'Proposta sintética para excluir',briefing:'Escopo sintético',
      model:{version:1,name:'Modelo sintético',baseCents:10000,monthlyCents:0,discountBps:0,lines:[]},
      quantities:{},commercial:{serviceTypes:['site'],optionalItems:[],payment:{downPaymentCents:0,installments:1}}}
    const draft=await write(page,commercial+'/proposals',draftInput)
    const publication=await write(page,commercial+'/proposals/'+draft.id+'/publish',{revision:1,validDays:7})
    await page.goto(origin+'/?view=proposals&record='+draft.id)
    await page.getByRole('button',{name:'Excluir proposta',exact:true}).click()
    const dialog=page.getByRole('dialog')
    await dialog.getByText(draft.title,{exact:true}).waitFor()
    await dialog.getByRole('button',{name:'Cancelar'}).click()
    await page.getByRole('heading',{name:draft.title}).waitFor()
    await page.getByRole('button',{name:'Excluir proposta',exact:true}).click()
    await dialog.getByRole('button',{name:'Excluir proposta',exact:true}).click()
    await page.getByText('Proposta excluída',{exact:true}).waitFor()
    await page.getByRole('heading',{name:'Propostas',exact:true}).waitFor()
    assert.equal(await page.getByText(draft.title,{exact:true}).count(),0)
    const revoked=await page.request.post(origin+commercial+'/public/read',{data:{token:publication.token}})
    assert.equal(revoked.status(),404)
    const signed=await write(page,commercial+'/proposals',{...draftInput,title:'Proposta sintética assinada'})
    const signedPath=commercial+'/proposals/'+signed.id
    const signedVersion=await write(page,signedPath+'/publish',{revision:1,validDays:7})
    const accepted=await write(page,commercial+'/public/decision',{
      token:signedVersion.token,versionId:signedVersion.version.id,decision:'accept',confirmed:true,representativeName:'Pessoa sintética',
    })
    const reviewed=await write(page,signedPath+'/contract',{version:accepted.contract?.version??1,title:'Contrato sintético',clauses:'Cláusula sintética de homologação.'},'PATCH')
    const published=await write(page,signedPath+'/contract/publish',{version:reviewed.version,reviewed:true})
    await write(page,signedPath+'/contract/formalize',{
      version:published.version,confirmed:true,fileName:'evidencia-sintetica.pdf',
      evidenceBase64:Buffer.from('%PDF-1.4\nEvidência sintética\n%%EOF').toString('base64'),
    })
    await page.goto(origin+'/?view=proposals&record='+signed.id)
    await page.getByRole('button',{name:'Arquivar proposta',exact:true}).click()
    await dialog.getByRole('button',{name:'Arquivar proposta',exact:true}).click()
    await page.getByText('Proposta arquivada',{exact:true}).waitFor()
    await page.getByRole('checkbox',{name:'Ver arquivadas'}).check()
    await page.getByText(signed.title,{exact:true}).waitFor()
    const archived=await (await page.request.get(origin+signedPath)).json()
    assert.ok(archived.archived_at&&archived.contract.has_evidence)

    const [isoDay]=(await pg.query("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS day")).rows
    await write(page,'/api/v1/personal/preferences',{morning_time:'00:00'},'PATCH')
    await write(page,'/api/v1/personal/finance/cycles',{name:'Cartão sintético',starts_on:isoDay.day,closes_on:isoDay.day})
    const personal=origin+'/?space=personal&view=personal-overview'
    const refreshed=page.waitForResponse(res=>res.url().endsWith('/api/v1/personal/finance/reminder'))
    await page.goto(personal)
    await page.getByRole('button',{name:'Registrar fatura'}).click()
    await page.getByLabel('Valor atual da fatura (R$)',{exact:true}).fill('100')
    await page.getByRole('button',{name:'Registrar fatura'}).click()
    await page.getByText(/Fatura registrada/).waitFor()
    assert.deepEqual(await (await refreshed).json(),{due:true})
    const afterSave=page.waitForResponse(res=>res.url().endsWith('/api/v1/personal/finance/reminder'))
    await page.goto(personal)
    assert.deepEqual(await (await afterSave).json(),{due:false})
    await page.getByRole('heading',{name:'Espaço para a sua vida.'}).waitFor()
    assert.equal(await page.locator('.personal-morning').count(),0)
    const phone=await pageFor('beta@example.invalid',390)
    const response=phone.waitForResponse(res=>res.url().endsWith('/api/v1/personal/finance/reminder'))
    await phone.goto(personal)
    assert.deepEqual(await (await response).json(),{due:false})
    await phone.getByRole('heading',{name:'Espaço para a sua vida.'}).waitFor()
    assert.equal(await phone.locator('.personal-morning').count(),0)
    assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
    assert.deepEqual(errors,[])
    console.log('PASS Chromium: Owner Admin, Beta desktop e mobile, rotas restritas, cancelamento/exclusão/link, arquivamento assinado e fatura entre sessões.')
  } finally {
    try { await browser?.close() } finally {
      if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
      await sql?.end({timeout:2});await wire?.stop();await pg?.close();await base.close()
    }
    for (const p of [port,dbPort].filter(Boolean)) await new Promise((resolve,reject)=>{
      const socket=net.connect({port:p,host:'127.0.0.1'})
      socket.once('connect',()=>{socket.destroy();reject(Error('A porta '+p+' continuou ocupada.'))})
      socket.once('error',error=>error.code==='ECONNREFUSED'?resolve():reject(error))
    })
    console.log('Encerramento confirmado: Chromium, HTTP e socket SQL da fixture.')
  }
}

run().catch(error=>{console.error(error);process.exitCode=1})
