// Navegador local com fixtures sintéticas, sem contato com serviços externos.
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const http = require('node:http')
const path = require('node:path')
const { chromium } = require(process.env.ABELHA_PLAYWRIGHT_MODULE || 'playwright')

const dist = path.resolve(__dirname, '../dist')
const output = path.resolve(process.env.ABELHA_ADMIN_EVIDENCE || path.join(__dirname, '../../.abelha-homologacao/prompt08/admin'))
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const now = '2026-11-28T15:30:00.000Z'
const orgId = '9ba326eb-3a58-4626-8288-34986551cc5f'
const ownerOrg = '28fc775a-ad23-4b2e-9b5a-5efaae04f0bc'
const userId = '73630168-f70c-41e2-b6d6-acd3abb9c86b'
const adminId = '09fcdf91-43ba-48b7-8149-5407280ab6c3'
const password = 'synthetic-browser-credential'
const key = 'commercial.proposals'
const catalog = [
  ['crm.basic', 'CRM e clientes', 'Gerencie sua carteira de clientes.', false, false, true],
  ['commercial.calculator', 'Calculadora avançada', 'Estruture valores, serviços e condições de pagamento.', true, false, true],
  [key, 'Propostas interativas', 'Prepare e publique apresentações comerciais.', true, true, true],
  ['commercial.contracts', 'Contratos comerciais', 'Formalize o aceite de propostas.', true, false, true],
  ['commercial.project_conversion', 'Conversão em projetos', 'Planeje as entregas do contrato.', true, false, true],
  ['commercial.prompt_generation', 'Geração de prompts', 'Elabore prompts para o projeto.', true, true, true],
  ['integrations.evolution', 'WhatsApp Evolution', 'Conectividade com o WhatsApp.', false, false, true],
  ['growth.outreach', 'Abelha Growth', 'Recurso reservado.', true, false, false],
].map(([key, label, description, premium, metered, implemented]) => ({ key, label, description, premium, metered, implemented, enabled: implemented, mode: 'global' }))
const plans = ['free', 'pro'].map(code => ({ code, name: code === 'free' ? 'Free' : 'Pro', description: code === 'free' ? 'CRM, projetos, tarefas e organização pessoal.' : 'Fluxo comercial completo e planejamento automático.', features: catalog.filter(feature => feature.implemented && (!feature.premium || code === 'pro')).map(feature => ({ key: feature.key, limit: feature.metered ? 20 : null })) }))
const directory = [
  { id: orgId, name: 'Estúdio Aurora', platformOwnerOrganization: false, createdAt: now, active: true, planCode: 'free', planSource: 'default', userCount: 1, lastActivityAt: now },
  { id: ownerOrg, name: 'Abelha Demonstração', platformOwnerOrganization: true, createdAt: now, active: true, planCode: 'pro', planSource: 'manual', userCount: 1, lastActivityAt: now },
]
const user = { id: userId, name: 'Bruna Martins', email: 'bruna@example.invalid', role: 'owner', active: true, platformActive: true, organizationActive: true, createdAt: now, lastActivityAt: now, organizationId: orgId, organizationName: directory[0].name, planCode: 'free', platformOwner: false }
const admin = { ...user, id: adminId, name: 'Operador de avaliação', email: 'owner@example.invalid', organizationId: ownerOrg, organizationName: directory[1].name, planCode: 'pro', platformOwner: true }
const overview = {
  users: { total: 2, active: 2, activityWindowDays: 30 }, organizations: { total: 2, active: 2, premium: 1 },
  plans: plans.map(plan => ({ code: plan.code, name: plan.name, count: 1 })), grants: { active: 0 }, features: { enabled: 7, total: 7 },
  usage: { operations: 3, periodStart: '2026-11-01' }, integrations: [
    { key: 'evolution', label: 'WhatsApp', state: 'unavailable', configuredOrganizations: 0 }, { key: 'delivery', label: 'Entregas', state: 'configured' },
  ],
}
const archived = {
  id: 'archived-fixture', title: 'Proposta arquivada', client_name: 'Empresa sintética', briefing: '', terms: '',
  quote: { lines: [], oneTimeCents: 360000, monthlyCents: 0, subtotalCents: 360000, discountCents: 0 },
  commercial: {}, presentation: {}, revision: 1, contract: null, project_id: null, created_at: now, updated_at: now, events: [],
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  const file = path.resolve(dist, '.' + (['/', '/admin'].includes(url.pathname) ? '/index.html' : url.pathname))
  if (!file.startsWith(dist + path.sep) || url.pathname.startsWith('/api/')) return res.writeHead(404).end()
  try {
    const body = await fs.readFile(file)
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end() }
})

function contextState() {
  return { viewer: admin, events: [], decisions: {}, writes: 0, sensitiveRequests: 0, userActive: true, commercialHistory: false, linkRevoked: false }
}

async function useFixtures(page, origin, state) {
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort()
    const backing = path => `/api/v1/platform-admin/${path}`
    const pathname = url.pathname
    const term = (url.searchParams.get('q') ?? '').toLowerCase()
    const list = items => ({ items, total: items.length, page: Number(url.searchParams.get('page') || 1), pageSize: 15 })
    const allowed = feature => feature.implemented && (!feature.premium || state.viewer.planCode === 'pro' || state.decisions[feature.key]?.decision === 'allow')
    const features = Object.fromEntries(catalog.map(feature => [feature.key, { allowed: allowed(feature), available: feature.implemented, source: 'plan', limit: null }]))
    if (pathname === '/api/v1/health') return route.fulfill({ json: { status: 'ok' } })
    if (pathname === '/api/auth/session') return route.fulfill({ json: { user: state.viewer } })
    if (pathname === '/api/v1/saas/access') return route.fulfill({ json: {
      platformAdmin: state.viewer.platformOwner, plan: { code: state.viewer.planCode, name: state.viewer.planCode === 'pro' ? 'Pro' : 'Free', source: 'default', billingExempt: state.viewer.platformOwner }, features, commercialHistory: state.commercialHistory,
    } })
    const proposalPath = '/api/v1/commercial/proposals'
    if (pathname === `${proposalPath}/${archived.id}/versions/version-1/revoke` && request.method() === 'POST') {
      state.linkRevoked = true
      return route.fulfill({ json: { ok: true } })
    }
    if (pathname === proposalPath || pathname === `${proposalPath}/${archived.id}`) {
      const status = state.linkRevoked ? 'revoked' : 'published'
      const record = { ...archived, status, versions: [{ id: 'version-1', number: 1, status,
        link_state: state.linkRevoked ? 'revoked' : 'active', published_at: now, expires_at: '2026-12-10T15:30:00.000Z' }] }
      return route.fulfill({ json: pathname === proposalPath ? (state.commercialHistory ? [record] : []) : record })
    }
    if (pathname.startsWith('/api/v1/platform-admin/')) {
      state.sensitiveRequests += 1
      if (!state.viewer.platformOwner) return route.fulfill({ status: 403, json: { error: 'Acesso restrito.' } })
      if (request.method() === 'PATCH') {
        const body = request.postDataJSON()
        assert.equal(request.headers()['x-abelha-client'], 'web')
        assert.equal(body.confirmed, true)
        assert.equal(body.reason, 'Homologação sintética')
        if (body.currentPassword !== password) return route.fulfill({ status: 403, json: { error: 'Senha atual inválida.' } })
        state.writes += 1
        const { currentPassword: _, reason, confirmed: __, ...action } = body
        let code, before, target
        if (pathname === backing(`organizations/${orgId}/features/${key}`)) {
          code = 'organization.entitlement'; target = key; before = state.decisions[key] ?? null; state.decisions[key] = action
        } else if (pathname === backing(`users/${userId}/status`)) {
          code = 'user.status'; target = userId; before = { active: state.userActive }; state.userActive = action.active
        } else return route.fulfill({ status: 404, json: { error: 'Operação de fixture ausente.' } })
        state.events.unshift({ id: String(state.writes), actorUserId: adminId, organizationId: orgId, action: code, target, before, after: action, reason, correlationId: `sample-${state.writes}`, createdAt: now })
        return route.fulfill({ json: { ok: true } })
      }
      if (pathname === backing('overview')) return route.fulfill({ json: overview })
      if (pathname === backing('organizations')) return route.fulfill({ json: list(directory.filter(item => item.name.toLowerCase().includes(term))) })
      if (pathname === backing('users')) return route.fulfill({ json: list([{ ...user, active: state.userActive, platformActive: state.userActive }, admin].filter(item => (item.name + item.email).toLowerCase().includes(term))) })
      if (pathname === backing('plans')) return route.fulfill({ json: plans })
      if (pathname === backing('features')) return route.fulfill({ json: catalog })
      if (pathname === backing('audit')) return route.fulfill({ json: list(state.events) })
      if (pathname === backing(`organizations/${orgId}`)) return route.fulfill({ json: {
        organization: directory[0], entitlements: catalog.map(feature => {
          const rule = state.decisions[feature.key]
          return { key: feature.key, decision: rule?.decision ?? null, expiresAt: rule?.expiresAt ?? null, overrideLimit: rule?.limit ?? null,
            flagEnabled: null, allowed: !feature.premium || rule?.decision === 'allow', source: rule ? (rule.decision === 'allow' ? 'manual' : 'revoked') : 'plan', limit: rule?.limit ?? null }
        }), usage: [{ key, periodStart: '2026-11-01', used: 2, limit: state.decisions[key]?.limit ?? null, remaining: state.decisions[key]?.limit ? state.decisions[key].limit - 2 : null }], audit: state.events,
      } })
      return route.fulfill({ status: 404, json: { error: 'Recurso de fixture ausente.' } })
    }
    if (pathname.startsWith('/api/')) return route.fulfill({ json: [] })
    return route.continue()
  })
}

async function verifyViewport(browser, origin, width) {
  const page = await browser.newPage({ viewport: { width, height: width > 600 ? 870 : 844 }, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'pt-BR' })
  const thrown = []
  page.on('pageerror', error => thrown.push(error.message))
  const state = contextState()
  try {
    await useFixtures(page, origin, state)
    await page.goto(origin + '/?view=quote-models')
    const menu = page.getByRole('button', { name: 'Abrir menu' })
    if (width < 1024) await menu.click()
    await page.getByRole('button', { name: 'Abelha Admin' }).click()
    await page.getByRole('heading', { name: 'Usuários cadastrados' }).waitFor()
    for (const theme of ['escuro', 'claro']) {
      assert.equal(await page.locator('nav[aria-label="Navegação administrativa"] [aria-current="page"]').count(), 1)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      await page.screenshot({ path: path.join(output, `visao-geral-${width}-${theme}.png`), fullPage: true })
      if (theme === 'escuro') await page.getByRole('button', { name: 'Ativar tema claro' }).click()
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
    }

    await page.getByRole('link', { name: 'Organizações', exact: true }).click()
    const search = page.getByRole('searchbox', { name: 'Buscar organização' })
    await search.fill('Sem correspondência')
    await page.getByRole('heading', { name: 'Nenhuma organização encontrada' }).waitFor()
    await page.getByRole('button', { name: 'Limpar busca' }).click()
    assert.equal(await search.evaluate(element => element === document.activeElement), true)
    await page.getByRole('link', { name: 'Abrir organização Estúdio Aurora' }).click()
    await page.getByRole('heading', { name: 'Acesso por recurso' }).waitFor()
    const accessButton = page.getByRole('button', { name: 'Gerenciar acesso a Propostas interativas' })
    const entitlement = page.getByRole('listitem').filter({ has: accessButton })
    await accessButton.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Acesso a Propostas interativas' })
    await dialog.getByRole('combobox', { name: 'Autorização comercial' }).press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(state.writes, 0)
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Gerenciar acesso a Propostas interativas')
    await accessButton.click()
    const choice = dialog.getByRole('combobox', { name: 'Autorização comercial' })
    await choice.selectOption('allow')
    await dialog.getByRole('spinbutton', { name: 'Limite mensal da concessão' }).fill('4')
    await dialog.getByLabel('Motivo da alteração').fill('Homologação sintética')
    assert.equal(await dialog.getByRole('button', { name: 'Salvar acesso' }).isDisabled(), true)
    await dialog.getByLabel('Senha atual').fill('invalid')
    await dialog.getByLabel('Confirmo esta alteração.').check()
    await dialog.getByRole('button', { name: 'Salvar acesso' }).click()
    await dialog.getByRole('alert').getByText('Senha atual inválida.').waitFor()
    assert.equal(await dialog.getByLabel('Senha atual').inputValue(), '')
    assert.equal(await dialog.getByRole('spinbutton').inputValue(), '4')
    await page.screenshot({ path: path.join(output, `confirmacao-acesso-${width}-claro.png`) })
    await dialog.getByLabel('Senha atual').fill(password)
    await dialog.getByRole('button', { name: 'Salvar acesso' }).click()
    await dialog.waitFor({ state: 'hidden' })
    await entitlement.getByText('Liberado', { exact: true }).waitFor()
    await page.getByText('2 disponíveis').waitFor()
    assert.equal(state.decisions[key].limit, 4)
    await page.getByRole('heading', { name: 'Organizações', exact: true }).focus()
    await page.screenshot({ path: path.join(output, `organizacao-com-concessao-${width}-claro.png`), fullPage: true })

    await accessButton.click()
    await choice.selectOption('deny')
    await dialog.getByLabel('Motivo da alteração').fill('Homologação sintética')
    await dialog.getByLabel('Senha atual').fill(password)
    await dialog.getByLabel('Confirmo esta alteração.').check()
    await dialog.getByRole('button', { name: 'Salvar acesso' }).click()
    await entitlement.getByText('Indisponível', { exact: true }).waitFor()
    await page.getByRole('heading', { name: 'Organizações', exact: true }).focus()
    await page.screenshot({ path: path.join(output, `organizacao-com-bloqueio-${width}-claro.png`), fullPage: true })
    await page.getByRole('link', { name: 'Ver auditoria' }).click()
    await page.getByText('Liberação comercial alterada', { exact: true }).first().waitFor()
    assert.equal(await page.getByText('Liberação comercial alterada', { exact: true }).count(), 2)
    await page.getByText('Liberação comercial alterada', { exact: true }).first().click()
    await page.getByText('Homologação sintética', { exact: true }).first().waitFor()

    await page.getByRole('link', { name: 'Usuários', exact: true }).click()
    await page.getByRole('button', { name: 'Suspender conta de Bruna Martins' }).click()
    const suspend = page.getByRole('dialog', { name: 'Suspender conta' })
    await suspend.getByLabel('Motivo da alteração').fill('Homologação sintética')
    await suspend.getByLabel('Senha atual').fill(password)
    await suspend.getByLabel('Confirmo esta alteração.').check()
    await suspend.getByRole('button', { name: 'Suspender conta' }).click()
    await page.getByRole('button', { name: 'Reativar conta de Bruna Martins' }).waitFor()
    assert.equal(state.writes, 3)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

    state.viewer = user
    const before = state.sensitiveRequests
    await page.goto(origin + '/admin')
    await page.getByRole('heading', { name: 'Acesso restrito' }).waitFor()
    assert.equal(state.sensitiveRequests, before)
    await page.goto(origin + '/?view=quote-models')
    await page.getByText('Calculadora avançada · Premium', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Abelha Admin' }).count(), 0)
    if (width < 1024) await menu.click()
    await page.getByRole('button', { name: 'Meu plano' }).click()
    const free = page.getByRole('dialog', { name: 'Meu plano' })
    await free.getByText('Free · Plano da organização').waitFor()
    assert.equal(await free.getByText('Premium · Indisponível', { exact: true }).count(), 5)
    await page.screenshot({ path: path.join(output, `meu-plano-free-${width}-claro.png`) })

    state.commercialHistory = true
    await page.goto(origin + '/?view=proposals')
    await page.getByText('Proposta arquivada', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Novo orçamento' }).count(), 0)
    await page.getByText(/Histórico de propostas disponível para consulta/).waitFor()
    await page.getByRole('button', { name: /Proposta arquivada/ }).click()
    await page.getByRole('button', { name: 'Revogar link' }).click()
    assert.equal(await page.getByRole('button', { name: 'Obter link' }).count(), 0)
    await page.getByRole('dialog', { name: 'Revogar link da proposta' }).getByRole('button', { name: 'Revogar link' }).click()
    await page.getByText('Link revogado', { exact: true }).last().waitFor()
    assert.equal(state.linkRevoked, true)

    state.viewer = { ...user, planCode: 'pro' }
    state.commercialHistory = false
    await page.goto(origin + '/?view=quote-models')
    await page.getByRole('heading', { name: 'Cliente e projeto' }).waitFor()
    if (width < 1024) await menu.click()
    await page.getByRole('button', { name: 'Meu plano' }).click()
    const pro = page.getByRole('dialog', { name: 'Meu plano' })
    await pro.getByText('Pro · Plano da organização').waitFor()
    assert.equal(await pro.getByText('Disponível', { exact: true }).count(), 5)
    await page.screenshot({ path: path.join(output, `meu-plano-pro-${width}-claro.png`) })
    assert.deepEqual(thrown, [])
    return { width, themes: ['dark', 'light'], confirmedWrites: state.writes, adminApiDeniedBeforeFetch: true, variants: ['free', 'pro'] }
  } finally { await page.close() }
}

async function main() {
  await fs.mkdir(output, { recursive: true })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const port = server.address().port
  let browser
  try {
    browser = await chromium.launch({ headless: true, ...(process.env.ABELHA_BROWSER_EXECUTABLE ? { executablePath: process.env.ABELHA_BROWSER_EXECUTABLE } : {}) })
    const widths = []
    for (const width of [1440, 390]) widths.push(await verifyViewport(browser, `http://127.0.0.1:${port}`, width))
    await fs.writeFile(path.join(output, 'resultado.json'), JSON.stringify({ widths }, null, 2) + '\n')
    console.log(JSON.stringify({ widths, temporaryPort: port }))
  } finally {
    try { await browser?.close() }
    finally {
      server.closeAllConnections()
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
      assert.equal(server.listening, false)
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
