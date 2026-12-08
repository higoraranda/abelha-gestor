const assert = require('node:assert/strict')
const { mkdir } = require('node:fs/promises')
const path = require('node:path')

module.exports = async function verifyProduct({ owner, beta, guest, origin, write, day, directory, mailbox }) {
  const personal = view => '/?space=personal&view=personal-' + view
  const project = await write(owner,'/api/v1/personal/projects',{
    name:'Planejamento sintético',description:'Organizar os prazos da semana.',next_step:'Revisar a primeira entrega',
  })
  const endpoint = '/api/v1/personal/projects/' + project.id
  await write(owner,endpoint+'/milestones',{title:'Preparar revisão',acceptance:'Ter a pauta revisada.'})
  assert.equal((await beta.request.get(origin+endpoint)).status(),404)
  await owner.goto(origin+personal('projects'))
  const stage = owner.getByRole('combobox',{name:/Mover Planejamento sintético/})
  await stage.focus()
  const [moved] = await Promise.all([
    owner.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith(endpoint+'/pipeline')),
    (async()=>{await stage.selectOption('development'); await owner.getByRole('button',{name:'Mover Planejamento sintético',exact:true}).press('Enter')})(),
  ])
  assert.equal(moved.status(),200)
  await owner.reload()
  await owner.getByRole('list',{name:'Projetos em Execução',exact:true}).getByText('Planejamento sintético',{exact:true}).waitFor()
  await owner.goto(origin+personal('projects')+'&record='+project.id)
  await owner.getByText('Preparar revisão',{exact:true}).waitFor()

  const month = day.slice(0,7)+'-01'
  await write(beta,'/api/v1/personal/finance/plans',{month,income:4500,budget:2700,savings_goal:600,saved:180})
  await write(beta,'/api/v1/personal/subscriptions',{name:'Biblioteca sintética',amount:120,frequency:'yearly',scope:'personal',due_on:day,category:'Leitura'})
  await write(beta,'/api/v1/personal/preferences',{morning_time:'08:30'},'PATCH')
  const finance = await (await beta.request.get(origin+'/api/v1/personal/finance')).json()
  assert.equal(Number(finance.plans.find(row=>row.month.startsWith(month)).saved),180)
  await beta.goto(origin+personal('finance'))
  await beta.getByRole('tab',{name:'Metas',exact:true}).click()
  await beta.getByText(/180,00/).first().waitFor()
  await beta.goto(origin+personal('subscriptions'))
  await beta.getByText('Biblioteca sintética',{exact:true}).first().waitFor()
  assert.equal((await beta.request.get(origin+'/api/v1/platform-admin/users')).status(),403)

  const find = owner.getByRole('button',{name:'Busca global',exact:true})
  await owner.goto(origin+'/?view=overview')
  await find.focus()
  await owner.keyboard.press('Enter')
  const search = owner.getByRole('dialog',{name:'Encontrar no Abelha'})
  await search.getByRole('textbox',{name:'Busca global'}).waitFor()
  await owner.keyboard.press('Escape')
  await search.waitFor({state:'hidden'})
  await owner.waitForFunction(()=>document.activeElement?.matches('button[aria-label="Busca global"]'))
  console.log('PASS 2.0.3: Kanban, marcos, isolamento, metas, assinaturas, preferências, Admin e foco.')

  const guestEmail='new-fixture@example.invalid'
  const invite=await write(owner,'/api/v1/account/invites',{email:guestEmail,validityHours:4})
  await guest.goto(origin+'/cadastro#convite='+invite.token)
  await guest.getByLabel('Nome',{exact:true}).fill('Pessoa convidada')
  await guest.getByLabel('E-mail do convite',{exact:true}).fill(guestEmail)
  await guest.getByLabel('Senha',{exact:true}).fill('synthetic sign-up password')
  const [delivery]=await Promise.all([
    guest.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/v1/account/register/code')),
    guest.getByRole('button',{name:'Enviar código',exact:true}).click(),
  ])
  assert.equal(delivery.status(),200,'Solicitação sintética: '+((await delivery.json()).error ?? delivery.status()))
  const otp=guest.locator('input[name=otp]')
  await otp.waitFor()
  const code=mailbox.get(guestEmail)?.split('\n').find(line=>/^\d{6}$/.test(line))
  assert.ok(code)
  if(directory){
    await mkdir(directory,{recursive:true})
    await guest.screenshot({path:path.join(directory,'otp-sintetico.png'),animations:'disabled'})
  }
  await otp.fill(code)
  await guest.getByRole('button',{name:'Confirmar e criar conta',exact:true}).click()
  await guest.getByRole('heading',{name:'E-mail confirmado',exact:true}).waitFor()
  await guest.goto(origin+'/redefinir-senha')
  mailbox.delete(guestEmail)
  await guest.locator('input[type=email]').fill(guestEmail)
  await guest.locator('button[type=submit]').click()
  await guest.getByRole('heading',{name:'Confira seu e-mail',exact:true}).waitFor()
  const link=mailbox.get(guestEmail)?.split('\n').find(line=>line.startsWith(origin+'/redefinir-senha#'))
  assert.ok(link)
  await guest.goto(link)
  await guest.getByLabel('Nova senha',{exact:true}).fill('synthetic changed password')
  await guest.getByLabel('Confirme a nova senha',{exact:true}).fill('synthetic changed password')
  await guest.locator('button[type=submit]').click()
  await guest.getByRole('heading',{name:'Senha redefinida',exact:true}).waitFor()
  console.log('PASS convite, OTP e recuperação no navegador com caixa sintética.')

  if(directory) {
    await mkdir(directory,{recursive:true})
    const screens = [
      ['meu-dia',beta,personal('overview'),'Meu dia'],
      ['projetos',owner,personal('projects'),'Projetos'],
      ['projeto',owner,personal('projects')+'&record='+project.id,'Planejamento sintético'],
      ['faturas-metas',beta,personal('finance'),/Faturas|Um registro/],
      ['assinaturas',beta,personal('subscriptions'),'Assinaturas'],
      ['preferencias',beta,personal('settings'),/Preferências|Configurações/],
      ['admin-inicio',owner,'/admin','Visão geral'],
      ['admin-usuarios',owner,'/admin?section=users','Usuários'],
      ['admin-organizacoes',owner,'/admin?section=organizations','Organizações'],
      ['admin-recursos',owner,'/admin?section=features','Funcionalidades'],
      ['admin-auditoria',owner,'/admin?section=audit','Auditoria'],
      ['login',guest,'/login','Entre no Abelha'],
      ['cadastro',guest,'/cadastro#convite='+'a'.repeat(43),/Crie sua conta/],
      ['recuperacao',guest,'/redefinir-senha','Esqueceu sua senha?'],
      ['redefinicao',guest,'/redefinir-senha#token='+'a'.repeat(43),'Crie uma nova senha'],
    ]
    for(const [name,page,route,title] of screens) {
      await page.goto(origin+route)
      await page.getByRole('heading',{name:title,exact:typeof title==='string'}).first().waitFor()
      for(const [width,height] of [[1920,1080],[1440,900],[1280,800],[768,1024],[390,844]]) {
        await page.setViewportSize({width,height})
        for(const theme of ['dark','light']) {
          await page.evaluate(theme=>{
            localStorage.setItem('abelha-theme',theme)
            document.documentElement.dataset.theme=theme
          },theme)
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
          const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
          assert.ok(overflow<=1,name+' '+width+' '+theme+' overflow='+overflow)
          await page.screenshot({path:path.join(directory,name+'-'+width+'x'+height+'-'+theme+'.png'),animations:'disabled'})
        }
      }
      await page.setViewportSize({width:1440,height:900})
    }
    console.log('PASS visual 2.0.3: '+screens.length*10+' capturas em cinco resoluções e dois temas.')
  }
  await owner.goto(origin+'/?view=overview')
  await owner.getByRole('button',{name:'Sair da conta',exact:true}).click()
  await owner.waitForURL(origin+'/login')
  assert.deepEqual(await owner.evaluate(()=>caches.keys()),[])
  await owner.goto(origin+'/admin')
  await owner.waitForURL(origin+'/login')
}
