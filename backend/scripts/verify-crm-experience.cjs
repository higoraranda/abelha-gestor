const assert = require('node:assert/strict')
const { mkdir } = require('node:fs/promises')
const path = require('node:path')

module.exports = async function verifyCrm({ page, pg, owner, origin, client, projectId, title, directory, seedProjects }) {
  await pg.query(`
    INSERT INTO saas_selective_flags(organization_id,feature_key,enabled)
    SELECT $1,key,true FROM saas_features
    WHERE key IN ('growth.outreach','growth.email_sequences','growth.lead_magnets','prospecting.advanced','prospecting.local_search','prospecting.external_query','prospecting.approach')
    ON CONFLICT (organization_id,feature_key) DO UPDATE SET enabled=true
  `, [owner.organization_id])
  const { rows: [receipt] } = await pg.query(`
    WITH fixture AS (
      INSERT INTO client_contracts(organization_id,client_id,service_name,gross_amount,final_amount,payment_method,
        development_start_date,development_end_date,contract_end_date)
      SELECT $1,$2,'Serviço financeiro sintético',850,850,'cash',today,today,today
      FROM (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today) date_context
      RETURNING id,organization_id,client_id,development_start_date
    )
    INSERT INTO receivables(organization_id,client_id,contract_id,description,kind,amount,due_date)
    SELECT organization_id,client_id,id,'Cobrança sintética','setup_installment',850,development_start_date FROM fixture
    RETURNING id,contract_id
  `, [owner.organization_id,client.id])

  await pg.query(`
    INSERT INTO receivables(organization_id,client_id,contract_id,description,kind,amount,due_date)
    SELECT $1,$2,$3,description,'setup_installment',amount,(now() AT TIME ZONE 'America/Sao_Paulo')::date + delta
    FROM (VALUES ('Cobrança vencida sintética',310,-2),('Cobrança futura sintética',475,2)) AS entries(description,amount,delta)
  `,[owner.organization_id,client.id,receipt.contract_id])

  const go = (view) => page.goto(origin+'/?view='+view)
  const heading = (name, level=1) => page.getByRole('main').getByRole('heading',{ name, exact:true, level })
  const button = (name) => page.getByRole('button',{ name, exact:true })
  const tab = (name) => page.getByRole('tab',{ name, exact:true })

  await go('deliveries')
  await heading('Projetos comerciais').waitFor()
  await page.getByLabel('Buscar projetos').fill(title)
  await button(title).click()
  await page.waitForURL('**/*commercialProject='+projectId)
  await heading(title).waitFor()
  const checklist = page.getByRole('region',{name:'Checklist de entregas'})
  const firstTask = checklist.getByRole('checkbox',{name:/^Concluir /}).and(checklist.locator('input:enabled')).first()
  const taskName = (await firstTask.getAttribute('aria-label')).replace(/^Concluir /,'')
  const [taskSaved] = await Promise.all([
    page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().includes('/api/v1/crm/tasks/')),
    firstTask.click(),
  ])
  assert.equal(taskSaved.status(),200)
  await page.reload()
  await checklist.getByRole('checkbox',{name:'Reabrir '+taskName,exact:true}).waitFor()
  await button('Abrir quadro de tarefas').click()
  const stage = page.getByLabel('Situação de '+taskName,{exact:true})
  await stage.focus()
  assert.equal(await stage.inputValue(),'done')
  const [moves] = await Promise.all([
    page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().includes('/api/v1/crm/tasks/')),
    stage.selectOption('in_progress'),
  ])
  assert.equal(moves.status(),200)
  await page.reload()
  await stage.waitFor()
  assert.equal(await stage.inputValue(),'in_progress')
  await go('proposals&commercialProject='+projectId)
  await page.getByText('Marcos do projeto',{exact:true}).waitFor()
  await page.getByText('Histórico do projeto',{exact:true}).click()
  await page.getByText('Contrato formalizado',{exact:true}).waitFor()
  await button('Financeiro do cliente').click()
  const customer = page.getByRole('dialog',{name:'Ficha financeira',exact:true})
  await customer.getByRole('button',{name:/Cobrança sintética/}).click()
  const charge = page.getByRole('dialog',{name:'Detalhe da cobrança',exact:true})
  await charge.getByRole('button',{name:'Dar baixa',exact:true}).click()
  const [paymentSaved] = await Promise.all([
    page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/'+receipt.id)),
    charge.getByRole('button',{name:'Confirmar pagamento',exact:true}).click(),
  ])
  assert.equal(paymentSaved.status(),200)
  const confirmed = await pg.query('SELECT status,paid_at FROM receivables WHERE id=$1',[receipt.id])
  assert.equal(confirmed.rows[0].status,'paid')
  assert.ok(confirmed.rows[0].paid_at)
  await charge.getByRole('button',{name:'Ver contrato',exact:true}).click()
  await page.waitForURL('**/*contract='+receipt.contract_id)
  await page.getByRole('tab',{name:'Contratos',exact:true,selected:true}).waitFor()
  await page.getByText('Serviço financeiro sintético',{exact:true}).waitFor()

  await go('finance')
  await heading('Financeiro').waitFor()
  await button('Registrar gasto').click()
  const expense = page.getByRole('dialog',{name:'Registrar gasto',exact:true})
  await expense.getByLabel('Descrição',{exact:true}).fill('Infraestrutura sintética')
  await expense.getByRole('combobox',{name:/Categoria/}).selectOption('infrastructure')
  await expense.getByLabel('Valor',{exact:true}).fill('120')
  await expense.getByRole('button',{name:'Registrar gasto',exact:true}).click()
  await expense.waitFor({state:'hidden'})
  await page.getByRole('table',{name:'Gastos registrados'}).getByText('Infraestrutura sintética',{exact:true}).waitFor()
  const finance = await (await page.request.get(origin+'/api/v1/finance/summary')).json()
  assert.equal(finance.receivedMonth,850)
  assert.equal(finance.expensesMonth,120)
  assert.equal(finance.balanceMonth,730)
  assert.equal(finance.openAmount,475)
  assert.equal(finance.overdueAmount,310)
  await page.getByRole('region',{name:'Resumo financeiro'}).getByText(/730,00/).waitFor()
  await tab('Cobranças').click()
  await button('Atrasadas').click()
  const charges = page.getByRole('table',{name:'Cobranças do negócio'})
  await charges.getByText('Cobrança vencida sintética',{exact:true}).waitFor()
  assert.equal(await charges.getByText('Cobrança futura sintética',{exact:true}).count(),0)
  await button('Todas').click()
  await Promise.all([
    page.waitForResponse(response=>{
      const url = new URL(response.url())
      return response.ok() && url.pathname==='/api/v1/finance/receivables' && url.searchParams.get('search')==='Cobrança futura sintética'
    }),
    page.getByLabel('Pesquisar cobranças',{exact:true}).fill('Cobrança futura sintética'),
  ])
  await charges.getByText('Cobrança futura sintética',{exact:true}).waitFor()
  await charges.getByText('Cobrança vencida sintética',{exact:true}).waitFor({state:'hidden'})
  assert.deepEqual(finance.expenseCategories.map(row=>[row.category,Number(row.amount)]),[['infrastructure',120]])

  await go('overview')
  await heading('Visão geral').waitFor()
  const metrics = page.getByRole('region',{name:'Indicadores comerciais'})
  await metrics.getByText(/850,00/).first().waitFor()
  await page.getByRole('button',{name:/3 meses/}).click()
  await page.getByRole('button',{name:/6 meses/}).click()

  await go('growth')
  await heading('Abelha Growth').waitFor()
  await button('Indicadores').click()
  await heading('Atividade comercial',2).waitFor()
  await go('leads')
  await heading('Busca Lead').waitFor()
  await page.getByRole('region',{name:'Configuração da pesquisa'}).waitFor()
  await heading('Oportunidades',2).waitFor()
  await page.getByLabel('Nicho',{exact:true}).fill('Estúdios de teste')
  await page.getByLabel('Cidade',{exact:true}).fill('Salto')
  await page.getByLabel('UF',{exact:true}).fill('SP')
  await button('Registrar manualmente').click()
  await page.getByLabel('Empresa',{exact:true}).fill('Estúdio Prospectado Sintético')
  await page.getByLabel('Página original',{exact:true}).fill('https://example.com/estudio-teste')
  await page.getByLabel('Fato observado',{exact:true}).fill('Página sintética registra um catálogo de serviços.')
  await button('Salvar oportunidade').click()
  const result = page.getByRole('region',{name:'Oportunidades',exact:true})
  await result.getByText('Estúdio Prospectado Sintético',{exact:true}).waitFor()
  await result.getByText('Evidências e ações',{exact:true}).click()
  await button('Importar para o CRM').click()
  await result.getByText('No CRM',{exact:true}).waitFor()
  await page.getByLabel('Resumo da pesquisa').getByText('Já no CRM',{exact:true}).waitFor()
  await page.reload()
  await page.locator('.lead-history').getByRole('button',{name:/Estúdios de teste/}).click()
  await result.getByText('No CRM',{exact:true}).waitFor()
  await page.getByLabel('Resumo da pesquisa').getByText('Já no CRM',{exact:true}).waitFor()

  await go('settings')
  await heading('Configurações').waitFor()
  await tab('Aparência').click()
  await button('Claro').click()
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light')
  await page.reload()
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='light')
  await tab('Segurança').click()
  assert.equal(await page.getByRole('link',{name:'Redefinir senha',exact:true}).getAttribute('href'),'/redefinir-senha')
  await tab('Notificações').click()
  await button('Ver avisos do CRM').click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await tab('Comercial').click()
  await button('Modelos de preço').click()
  await page.waitForURL('**/*settings=models')
  await page.getByRole('main').getByRole('heading',{name:'Modelos de preço',exact:true}).waitFor()
  console.log('PASS 2.0.2: projetos, checklist persistido, ficha, baixa, contrato, painel, Growth, Busca Lead e Configurações.')

  if (!directory) return
  await seedProjects()
  await mkdir(directory,{recursive:true})
  await pg.query(`
    INSERT INTO reminders(organization_id,title,description,due_at,linked_type,linked_id)
    SELECT $1, kind || ' · ' || offset_day, 'Compromisso sintético da comparação visual.',
      ((now() AT TIME ZONE 'America/Sao_Paulo')::date + offset_day + make_time(9 + offset_day % 8, 0, 0)) AT TIME ZONE 'America/Sao_Paulo',
      'client',$2
    FROM generate_series(0,11) AS offset_day
    CROSS JOIN LATERAL (SELECT (ARRAY['Retorno','Revisão','Alinhamento','Entrega'])[1 + offset_day % 4] AS kind) event
  `,[owner.organization_id,client.id])
  await pg.query(`
    INSERT INTO receivables(organization_id,client_id,contract_id,description,kind,amount,due_date,status,paid_at)
    SELECT $1,$2,$3,'Pagamento de teste · ' || n,'setup_installment',400 + n * 115,
      snapshot_day::date,'paid',snapshot_day AT TIME ZONE 'America/Sao_Paulo'
    FROM generate_series(1,5) n
    CROSS JOIN LATERAL (SELECT date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - n * interval '1 month' + interval '6 days' AS snapshot_day) fixture
  `,[owner.organization_id,client.id,receipt.contract_id])
  const screens = [
    ['overview','overview','Visão geral',()=>metrics.getByText(/850,00/).first().waitFor()],
    ['agenda','agenda','Agenda',()=>page.getByRole('button',{name:'Novo compromisso',exact:true}).waitFor()],
    ['finance','finance','Financeiro',()=>page.getByText('Cobrança sintética',{exact:true}).first().waitFor()],
    ['growth','growth','Abelha Growth',()=>button('Plano de ação').waitFor()],
    ['growth-indicators','growth','Abelha Growth',async()=>{await button('Indicadores').click();await heading('Atividade comercial',2).waitFor()}],
    ['leads','leads','Busca Lead',async()=>{await page.locator('.lead-history').getByRole('button',{name:/Estúdios de teste/}).click();await result.getByText('No CRM',{exact:true}).waitFor()}],
    ['projects','deliveries','Projetos comerciais',()=>button(title).waitFor()],
    ['project-detail','proposals&commercialProject='+projectId,title,()=>checklist.waitFor()],
    ['settings','settings','Configurações',()=>heading('Dados da conta',2).waitFor()],
  ]
  for(const [name,route,pageTitle,ready] of screens){
    await go(route)
    await heading(pageTitle).waitFor()
    await ready()
    for(const [width,height] of [[1440,900],[1920,1080],[1280,800],[768,1024],[390,844]]){
      await page.setViewportSize({width,height})
      for(const theme of ['dark','light']){
        const html=page.locator('html')
        if (await html.getAttribute('data-theme')!==theme) await button(theme==='light'?'Ativar tema claro':'Ativar tema escuro').click()
        await page.waitForFunction(value=>document.documentElement.dataset.theme===value,theme)
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
        assert.ok(overflow<=1,name+' '+width+' '+theme+' overflow='+overflow)
        if (width === 390) {
          const active = page.locator('.workspace-modules [aria-current="page"]')
          if (await active.count()) {
            await page.waitForFunction(() => {
              const nav = document.querySelector('.workspace-modules')
              const current = nav?.querySelector('[aria-current=page]')
              if (!current) return false
              const frame = nav.getBoundingClientRect()
              const item = current.getBoundingClientRect()
              return item.left >= frame.left - 1 && item.right <= frame.right + 1
            })
          }
        }
        await page.screenshot({path:path.join(directory,name+'-'+width+'x'+height+'-'+theme+'.png'),animations:'disabled'})
      }
    }
    await page.setViewportSize({width:1440,height:900})
  }
  console.log('PASS visual CRM: '+screens.length*10+' estados em cinco resoluções e dois temas.')
}









