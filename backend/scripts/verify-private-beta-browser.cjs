// Build both workspaces first. All HTTP, identities, and data stay on loopback.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const { mkdir, readFile } = require('node:fs/promises')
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
const captureDirectory = process.env.ABELHA_CORE_CAPTURE_DIRECTORY
const productDirectory = process.env.ABELHA_PRODUCT_CAPTURE_DIRECTORY
const verifyProduct = process.env.ABELHA_VERIFY_PRODUCT === '1' || Boolean(productDirectory)
const crmCaptureDirectory = process.env.ABELHA_CRM_CAPTURE_DIRECTORY
const verifyCrmExperience = process.env.ABELHA_VERIFY_CRM === '1' || Boolean(crmCaptureDirectory)

async function run() {
  const base = new PGlite()
  let pg, wire, sql, server, browser, port, dbPort
  const originalFetch = globalThis.fetch
  const mailbox = new Map()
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
      '20261130_saas_lead_intelligence','20261201_saas_growth',
    ]
    for (const migration of migrations) await pg.exec(await readFile(path.join(database,'migrations',migration+'.sql'),'utf8'))
    await pg.query('INSERT INTO saas_platform_owner(organization_id,user_id) VALUES($1,$2)',[owner.organization_id,owner.id])
    await pg.query("INSERT INTO saas_organization_plans VALUES($1,'pro','manual')",[owner.organization_id])
    const betaUser=await insertUser('beta@example.invalid','Beta sintético','member',true)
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
    if (verifyProduct) {
      Object.assign(process.env,{ABELHA_OTP_SECRET:randomUUID()+randomUUID(),
        ABELHA_OTP_RESEND_API_KEY:'synthetic-mail-only',ABELHA_OTP_FROM:'fixture@example.invalid'})
      globalThis.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input.toString())
        if(url.origin===origin) return originalFetch(input,init)
        assert.equal(url.href,'https://api.resend.com/emails')
        const message = JSON.parse(init.body)
        assert.ok(message.to.every(email=>email.endsWith('@example.invalid')))
        mailbox.set(message.to[0],message.text)
        return Response.json({id:'synthetic-mail-only'})
      }
    }
    require('../dist/auth.config').authConfig.logger={error(){},warn(){},debug(){}}
    browser = await chromium.launch({headless:true,executablePath:process.env.ABELHA_BROWSER_EXECUTABLE})
    const errors=[]
    async function pageFor(email, width) {
      const context=await browser.newContext({viewport:{width,height:880},colorScheme:'dark',timezoneId:'America/Sao_Paulo',serviceWorkers:'allow'})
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
    await ownerPage.waitForFunction(()=>document.querySelector('[data-pwa-worker="activated"]')!==null)
    assert.deepEqual(await ownerPage.evaluate(()=>caches.keys()),[])
    await ownerPage.goto(origin+'/admin?section=users')
    await ownerPage.getByRole('heading',{name:'Usuários',exact:true}).waitFor()
    await ownerPage.getByText('Beta Tester',{exact:true}).waitFor()


    await ownerPage.goto(origin+'/?view=clients')
    await ownerPage.getByRole('button',{name:'Novo contato',exact:true}).click()
    const newContact = ownerPage.getByRole('dialog',{name:'Novo contato',exact:true})
    await newContact.getByLabel('Nome',{exact:true}).fill('Estúdio de teste')
    const createdContact = ownerPage.waitForResponse(res=>res.request().method()==='POST'&&res.url().endsWith('/api/v1/clients'))
    await newContact.getByRole('button',{name:'Salvar contato',exact:true}).click()
    assert.equal((await createdContact).status(),201)
    const coreClient=await (await createdContact).json()
    await ownerPage.getByText('Estúdio de teste',{exact:true}).first().waitFor()
    await ownerPage.goto(origin+'/?view=pipeline&client='+coreClient.id)

    const title='Portal de atendimento'
    const details='Escopo inicial da negociação sintética.'
    await ownerPage.getByRole('button',{name:'Nova oportunidade',exact:true}).click()
    const dealForm=ownerPage.getByRole('dialog',{name:'Nova oportunidade',exact:true})
    await dealForm.getByLabel('Oportunidade',{exact:true}).fill(title)
    await dealForm.getByLabel('Valor previsto',{exact:true}).fill('1200')
    await dealForm.getByLabel('Detalhes',{exact:true}).fill(details)
    const createdDeal=ownerPage.waitForResponse(res=>res.request().method()==='POST'&&res.url().endsWith('/api/v1/crm/opportunities'))
    await dealForm.getByRole('button',{name:'Salvar oportunidade',exact:true}).click()
    assert.equal((await createdDeal).status(),201)
    const deal=await (await createdDeal).json()

    await ownerPage.getByRole('button',{name:/^Quadro$/}).click()
    const card=ownerPage.locator('.pipeline-card').filter({hasText:title})
    const proposalColumn=ownerPage.getByRole('region',{name:'Proposta',exact:true})
    await card.waitFor()
    const moved=ownerPage.waitForResponse(res=>res.request().method()==='PATCH'&&res.url().endsWith('/api/v1/crm/opportunities/'+deal.id))
    await card.dragTo(proposalColumn.locator('.pipeline-column-heading'))
    assert.equal((await moved).status(),200)
    assert.equal((await (await moved).json()).stage,'proposal')
    await ownerPage.reload()
    await ownerPage.getByRole('button',{name:/^Quadro$/}).click()
    await proposalColumn.getByRole('button',{name:title,exact:true}).click()
    const dealDetail=ownerPage.getByRole('dialog',{name:'Detalhes da oportunidade'})
    await dealDetail.getByRole('button',{name:'Criar orçamento',exact:true}).click()
    await ownerPage.getByRole('heading',{name:'Calculadora de valores',exact:true}).waitFor()
    await ownerPage.getByText('Cliente vinculado',{exact:true}).waitFor()
    assert.equal(await ownerPage.getByLabel('Nome do projeto',{exact:true}).inputValue(),title)
    assert.equal(await ownerPage.getByLabel('Briefing',{exact:true}).inputValue(),details)
    await ownerPage.getByLabel('Investimento base (R$)',{exact:true}).fill('1500')
    await ownerPage.getByRole('button',{name:'Revisar orçamento',exact:true}).click()
    const newProposal=ownerPage.waitForResponse(res=>res.request().method()==='POST'&&res.url().endsWith('/api/v1/commercial/proposals'))
    await ownerPage.getByRole('button',{name:'Gerar proposta',exact:true}).click()
    assert.equal((await newProposal).status(),201)
    const proposal=await (await newProposal).json()
    const proposalPath=commercial+'/proposals/'+proposal.id
    const detail=(await (await ownerPage.request.get(origin+proposalPath)).json())
    assert.equal(detail.opportunity_id,deal.id)
    assert.equal(detail.quote.oneTimeCents,150000)
    await ownerPage.getByRole('button',{name:'Publicar proposta',exact:true}).click()
    const publishing=ownerPage.getByRole('dialog',{name:'Publicar proposta',exact:true})
    await publishing.getByRole('button',{name:'Publicar e gerar link',exact:true}).click()
    const publicLink=await ownerPage.getByRole('link',{name:'Abrir link',exact:true}).getAttribute('href')
    assert.ok(publicLink?.startsWith(origin+'/proposta#'))
    const privateContext=await browser.newContext({viewport:{width:1440,height:900},timezoneId:'America/Sao_Paulo'})
    await privateContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort())
    const recipient=await privateContext.newPage()
    recipient.on('pageerror',error=>errors.push(error.message))
    await recipient.goto(publicLink)
    await recipient.getByRole('button',{name:'Confirmar proposta e seguir para o contrato',exact:true}).click()
    await recipient.getByLabel('Nome do representante autorizado',{exact:true}).fill('Pessoa sintética')
    await recipient.getByRole('checkbox',{name:/Confirmo que li/}).check()
    await recipient.getByRole('button',{name:'Registrar aceite',exact:true}).click()
    await recipient.getByText(/proposta aceita/i).first().waitFor()
    const acceptedCore=(await (await ownerPage.request.get(origin+proposalPath)).json())
    const reviewedCore=await write(ownerPage,proposalPath+'/contract',{
      version:acceptedCore.contract.version,title:'Instrumento sintético',clauses:'Cláusulas revisadas para o cenário local.',
    },'PATCH')
    const releasedCore=await write(ownerPage,proposalPath+'/contract/publish',{version:reviewedCore.version,reviewed:true})
    const completedCore=await write(ownerPage,proposalPath+'/contract/formalize',{
      version:releasedCore.version,confirmed:true,fileName:'instrumento-sintetico.pdf',
      evidenceBase64:Buffer.from('%PDF-1.4\nEvidência sintética\n%%EOF').toString('base64'),
    })
    assert.ok(completedCore.project_id)
    const pipelineState=await (await ownerPage.request.get(origin+'/api/v1/crm/opportunities?opportunityId='+deal.id)).json()
    assert.equal(pipelineState.items[0].stage,'won')
    const archivedClient=await (await ownerPage.request.get(origin+commercial+'/proposals?clientId='+coreClient.id)).json()
    assert.ok(archivedClient.some(row=>row.id===proposal.id&&row.project_id===completedCore.project_id))

    const pending=await write(ownerPage,'/api/v1/crm/opportunities',{
      client_id:coreClient.id,title:'Acompanhamento do portal',amount:420,expected_close:deal.expected_close.slice(0,10),
    })
    await ownerPage.goto(origin+'/?view=clients&record='+coreClient.id)
    await ownerPage.getByRole('heading',{name:/Estúdio de teste/}).waitFor()
    await ownerPage.getByRole('button',{name:'Editar cadastro',exact:true}).click()
    const editContact=ownerPage.getByRole('dialog')
    await editContact.getByLabel('Nome',{exact:true}).fill('Estúdio de teste atualizado')
    const editedContact=ownerPage.waitForResponse(res=>res.request().method()==='PATCH'&&res.url().endsWith('/api/v1/clients/'+coreClient.id))
    await editContact.getByRole('button',{name:/Salvar/}).click()
    assert.equal((await editedContact).status(),200)

    await ownerPage.getByRole('tab',{name:'Propostas e projetos',exact:true}).click()
    await ownerPage.getByRole('button',{name:title,exact:true}).waitFor()
    await ownerPage.getByRole('button',{name:'Abrir projeto',exact:true}).waitFor()
    await ownerPage.getByRole('tab',{name:'Visão geral',exact:true}).click()
    await ownerPage.getByRole('button',{name:'Ver propostas',exact:true}).click()
    await ownerPage.waitForURL('**/*view=proposals&client=*')
    await ownerPage.getByText(title,{exact:true}).first().waitFor()

    const rejectedDraft=await write(ownerPage,commercial+'/proposals',{
      clientId:coreClient.id,title:'Alternativa sintética',briefing:details,
      model:detail.model,quantities:detail.quantities,commercial:detail.commercial,
    })
    const rejectedPath=commercial+'/proposals/'+rejectedDraft.id
    const rejectedLink=await write(ownerPage,rejectedPath+'/publish',{revision:1,validDays:7})
    const rejectedPage=await privateContext.newPage()
    rejectedPage.on('pageerror',error=>errors.push(error.message))
    await rejectedPage.goto(origin+'/proposta#'+encodeURIComponent(rejectedLink.token))
    await rejectedPage.getByRole('button',{name:'Não confirmar proposta',exact:true}).click()
    await rejectedPage.getByRole('checkbox',{name:/Confirmo que desejo recusar/}).check()
    await rejectedPage.getByRole('button',{name:'Registrar recusa',exact:true}).click()
    await rejectedPage.getByText('Recusa registrada. Obrigado pelo retorno.',{exact:true}).waitFor()
    const rejectedDetail=await (await ownerPage.request.get(origin+rejectedPath)).json()
    assert.equal(rejectedDetail.status,'refused')
    assert.equal(rejectedDetail.contract,null)

    const disposable=await write(ownerPage,'/api/v1/clients',{name:'Cadastro descartável'})
    await ownerPage.goto(origin+'/?view=clients&record='+disposable.id)
    await ownerPage.getByRole('button',{name:'Excluir cliente',exact:true}).click()
    const deletion=ownerPage.waitForResponse(res=>res.request().method()==='DELETE'&&res.url().endsWith('/api/v1/clients/'+disposable.id))
    await ownerPage.getByRole('dialog').getByRole('button',{name:'Confirmar exclusão',exact:true}).click()
    assert.equal((await deletion).status(),204)
    assert.equal((await ownerPage.request.get(origin+'/api/v1/clients/'+disposable.id)).status(),404)

    console.log('PASS 2.0.1: cliente, negócio, drag persistido, orçamento com vínculo, publicação e aceite, contrato, projeto e histórico filtrado.')


    if (verifyCrmExperience) {
      await require('./verify-crm-experience.cjs')({
        page:ownerPage,pg,owner,origin,client:coreClient,projectId:completedCore.project_id,title,directory:crmCaptureDirectory,
        seedProjects: async () => {
          const projects = [
            ['Página de agendamentos',0], ['Cadastro de fornecedores',2], ['Portal de serviços',3],
            ['Painel de operações',5], ['Catálogo institucional',8], ['Central de solicitações',1],
          ]
          for (const [title, completed] of projects) {
            const contact=await write(ownerPage,'/api/v1/clients',{name:'Conta de teste · '+title})
            const draft=await write(ownerPage,commercial+'/proposals',{
              clientId:contact.id,title,briefing:details,model:detail.model,quantities:detail.quantities,commercial:detail.commercial,
            })
            const path=commercial+'/proposals/'+draft.id
            const link=await write(ownerPage,path+'/publish',{revision:1,validDays:7})
            const acceptance=await write(recipient,commercial+'/public/decision',{
              token:link.token,versionId:link.version.id,decision:'accept',confirmed:true,representativeName:'Pessoa sintética',
            })
            const reviewed=await write(ownerPage,path+'/contract',{
              version:acceptance.contract?.version??1,title:'Instrumento sintético',clauses:'Cláusula sintética para a matriz visual.',
            },'PATCH')
            const agreement=await write(ownerPage,path+'/contract/publish',{version:reviewed.version,reviewed:true})
            const project=await write(ownerPage,path+'/contract/formalize',{
              version:agreement.version,confirmed:true,fileName:'instrumento-sintetico.pdf',
              evidenceBase64:Buffer.from('%PDF-1.4\nEvidência sintética\n%%EOF').toString('base64'),
            })
            await pg.query(`
              UPDATE delivery_tasks SET status='done',previous_status='todo'
              WHERE id IN (SELECT id FROM delivery_tasks WHERE organization_id=$1 AND project_id=$2 ORDER BY position,id LIMIT $3)
            `,[owner.organization_id,project.project_id,completed])
          }
        },
      })
    }

    if (captureDirectory) {
      await mkdir(captureDirectory,{recursive:true})
      for(const [name,stage,amount] of [
        ['Projeto de catálogo','proposal',1900],
        ['Automação de solicitações','negotiation',2400],
        ['Portal de serviços','closing',3500],
        ['Diagnóstico de operação','qualification',1200],
        ['Automação de orçamento','qualification',2100],
        ['Integração de atendimento','proposal',5400],
        ['Painel de indicadores','negotiation',3200],
        ['Catálogo de serviços','closing',4600],
        ['Mapeamento de operações','qualification',1700],
        ['Revisão de atendimento','qualification',2600],
        ['Central de treinamento','proposal',3800],
        ['Portal de documentação','proposal',4300],
        ['Integração de pedidos','negotiation',3100],
        ['Painel de atendimento','negotiation',5100],
        ['Área de suporte','closing',2800],
        ['Revisão de catálogo','closing',5600],
      ]){
        const fixtureClient=await write(ownerPage,'/api/v1/clients',{name:'Carteira · '+name,email:stage+'.'+amount+'@example.invalid',notes:'Conta sintética para validar a carteira.'})
        await write(ownerPage,'/api/v1/crm/opportunities',{
          client_id:fixtureClient.id,title:name,amount,expected_close:deal.expected_close.slice(0,10),stage,
        })
      }
      const screens = {
        pipeline:'/?view=pipeline',
        clientes:'/?view=clients',
        perfil:'/?view=clients&record='+coreClient.id,
        calculadora:'/?view=quote-models&pipelineOpportunity='+pending.id,
        propostas:'/?view=proposals&client='+coreClient.id,
        contrato:'/?view=proposals&record='+proposal.id,
      }
      for(const [name,route] of Object.entries(screens)){
        await ownerPage.goto(origin+route)
        const main=ownerPage.getByRole('main')
        await main.getByRole('heading',{level:1}).first().waitFor()
        if(name==='calculadora')await main.getByText('Cliente vinculado',{exact:true}).waitFor()
        if(name==='perfil')await main.getByRole('heading',{name:'Estúdio de teste atualizado',exact:true}).waitFor()
        for(const [width,height] of [[1440,900],[1920,1080],[1280,800],[768,1024],[390,844]]){
          await ownerPage.setViewportSize({width,height})
          for(const theme of ['dark','light']){
            if(await ownerPage.locator('html').getAttribute('data-theme')!==theme){
              await ownerPage.getByRole('button',{name:theme==='light'?'Ativar tema claro':'Ativar tema escuro',exact:true}).click()
            }
            await ownerPage.waitForFunction(theme=>document.documentElement.dataset.theme===theme,theme)
            await ownerPage.waitForTimeout(210)
            const overflow=await ownerPage.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
            assert.ok(overflow<=1,name+' '+width+' '+theme+' overflow='+overflow)
            await ownerPage.screenshot({path:path.join(captureDirectory,name+'-'+width+'x'+height+'-'+theme+'.png')})
          }
        }
        await ownerPage.setViewportSize({width:1440,height:900})
      }
      for(const [width,height] of [[1440,900],[1920,1080],[1280,800],[768,1024],[390,844]]){
        await recipient.setViewportSize({width,height})
        for(const theme of ['dark','light']){
          await recipient.evaluate(theme=>{
            localStorage.setItem('abelha-theme',theme)
            document.documentElement.dataset.theme=theme
          },theme)
          assert.ok(await recipient.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1)
          await recipient.screenshot({path:path.join(captureDirectory,'proposta-publica-'+width+'x'+height+'-'+theme+'.png')})
        }
      }
      console.log('PASS responsividade do núcleo comercial: 70 estados entre desktop, notebook, tablet, celular e dois temas.')
    }

    const page=await pageFor('beta@example.invalid',1440)
    await page.getByRole('heading',{name:'Visão geral',exact:true}).waitFor()
    const nav=page.getByRole('navigation',{name:'Navegação principal'})
    for(const label of ['Clientes','Agenda','Financeiro','Projetos e tarefas','Configurações']) {
      await nav.getByRole('button',{name:label,exact:true}).waitFor()
    }
    await page.locator('summary[aria-label=Ferramentas]').click()
    const tools=page.getByRole('navigation',{name:'Ferramentas comerciais'})
    for(const label of ['Propostas e contratos','Calculadora']) {
      await tools.getByRole('button',{name:label,exact:true}).waitFor()
    }
    assert.equal(await nav.getByText(/Pipeline|Growth|Conversas/).count(),0)
    assert.equal(await tools.getByText(/Busca Lead|Indicadores/).count(),0)
    assert.equal(await page.getByRole('button',{name:'Meu plano'}).count(),0)
    await nav.getByRole('button',{name:'Agenda',exact:true}).click()
    await page.getByRole('button',{name:'Semana',exact:true}).click()
    assert.equal(await page.locator('.calendar-grid-week [data-agenda-day]').count(),7)
    for(const route of ['/?view=pipeline','/?view=leads','/?view=growth','/admin']) {
      await page.goto(origin+route)
      await page.getByRole('heading',{name:'Acesso restrito'}).waitFor()
    }

    await page.goto(origin+'/?space=personal&view=personal-prices')
    await page.getByRole('heading',{name:'Meu dia',exact:true}).waitFor()

    const client=await write(page,'/api/v1/clients',{name:'Cliente sintético'})
    const draftInput={clientId:client.id,title:'Proposta sintética para excluir',briefing:'Escopo sintético',
      model:{version:1,name:'Modelo sintético',baseCents:10000,monthlyCents:0,discountBps:0,lines:[]},
      quantities:{},commercial:{serviceTypes:['site'],optionalItems:[],payment:{downPaymentCents:0,installments:1}}}

    const betaDeal = (await pg.query(
      "INSERT INTO opportunities(organization_id,client_id,title,amount,expected_close) VALUES($1,$2,'Negociação de teste Beta',250,'2027-01-15') RETURNING id",
      [betaUser.organization_id,client.id],
    )).rows[0]
    const linkedBetaInput = {...draftInput,pipelineOpportunityId:betaDeal.id}
    const tryLinked = () => page.request.post(origin+commercial+'/proposals',{data:linkedBetaInput,headers:{'X-Abelha-Client':'web'}})
    assert.equal((await tryLinked()).status(),403)
    assert.equal((await page.request.get(origin+proposalPath)).status(),404)
    await pg.query("INSERT INTO saas_entitlement_overrides VALUES($1,'beta.pipeline','grant',NULL,NULL)",[betaUser.organization_id])
    const linkedBeta = await tryLinked()
    assert.equal(linkedBeta.status(),201)
    const betaLinkedDraft = await linkedBeta.json()
    await pg.query("DELETE FROM saas_entitlement_overrides WHERE organization_id=$1 AND feature_key='beta.pipeline'",[betaUser.organization_id])
    assert.equal((await tryLinked()).status(),403)
    await write(page,commercial+'/proposals/'+betaLinkedDraft.id,undefined,'DELETE')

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
    await page.getByRole('button',{name:'Arquivadas',exact:true}).click()
    await page.getByText(signed.title,{exact:true}).waitFor()
    const archived=await (await page.request.get(origin+signedPath)).json()
    assert.ok(archived.archived_at&&archived.contract.has_evidence)

    const [isoDay]=(await pg.query("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS day")).rows
    await write(page,'/api/v1/personal/preferences',{morning_time:'00:00'},'PATCH')
    await write(page,'/api/v1/personal/finance/cycles',{name:'Cartão sintético',starts_on:isoDay.day,closes_on:isoDay.day})
    const personal=origin+'/?space=personal&view=personal-overview'
    const refreshed=page.waitForResponse(res=>res.url().endsWith('/api/v1/personal/finance/reminder'))
    await page.goto(personal)
    await page.getByRole('button',{name:'Atualizar fatura',exact:true}).click()
    await page.getByLabel('Valor atual da fatura (R$)',{exact:true}).fill('100')
    await page.getByRole('button',{name:'Registrar fatura'}).click()
    await page.getByText(/Fatura registrada/).waitFor()
    assert.deepEqual(await (await refreshed).json(),{due:true})
    const afterSave=page.waitForResponse(res=>res.url().endsWith('/api/v1/personal/finance/reminder'))
    await page.goto(personal)
    assert.deepEqual(await (await afterSave).json(),{due:false})
    await page.getByRole('heading',{name:'Meu dia',exact:true}).waitFor()
    await page.getByText('Sem lembrete pendente',{exact:true}).waitFor()
    assert.equal(await page.getByRole('button',{name:'Atualizar fatura',exact:true}).count(),0)
    const phone=await pageFor('beta@example.invalid',390)
    const response=phone.waitForResponse(res=>res.url().endsWith('/api/v1/personal/finance/reminder'))
    await phone.goto(personal)
    assert.deepEqual(await (await response).json(),{due:false})
    await phone.getByRole('heading',{name:'Meu dia',exact:true}).waitFor()
    await phone.getByText('Sem lembrete pendente',{exact:true}).waitFor()
    assert.equal(await phone.getByRole('button',{name:'Atualizar fatura',exact:true}).count(),0)
    assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
    if (verifyProduct) await require('./verify-personal-admin-browser.cjs')({
      owner:ownerPage,beta:page,guest:recipient,origin,write,day:isoDay.day,directory:productDirectory,mailbox,
    })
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
