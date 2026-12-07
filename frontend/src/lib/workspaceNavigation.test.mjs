import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(relativePath, aliases = {}) {
  const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } })
  const exports = {}
  new Function('require', 'exports', outputText)(id => id in aliases ? aliases[id] : require(id), exports)
  return exports
}

const navigation = load('./navigation.ts')
const { commercialPermissions, commercialFeatures } = load('./saas.ts')
const { default: AppSidebar } = load('../components/layout/AppSidebar.tsx', {
  '@/lib/navigation': navigation,
  '@/components/ui/ThemeToggle': { __esModule: true, default: () => createElement('button', { type: 'button' }, 'Ativar tema claro') },
})
const noop = () => {}
const render = (space, activeView, commercialEnabled = false, onAdmin, growthEnabled = false) => renderToStaticMarkup(createElement(AppSidebar, {
  space, activeView, commercialEnabled, growthEnabled, pendingReminders: 2, onChange: noop, onSpace: noop,
  onSearch: noop, onNotifications: noop, onExport: noop, onCreate: noop, onLogout: noop, onAdmin,
}))

test('CRM puts every section and its active deliveries button in the left sidebar', () => {
  const html = render('crm', 'deliveries', true, undefined, true)
  assert.match(html, /<aside\b[\s\S]+<\/aside>$/)
  assert.match(html, /<nav[^>]+aria-label="Navegação principal"/)
  for (const { label } of navigation.NAVIGATION) assert.ok(html.includes(`>${label}</span>`), label)
  assert.match(html.match(/<button[^>]+aria-current="page"[^>]*>.*?<\/button>/)?.[0] ?? '', /<span>Projetos e tarefas<\/span>/)
  assert.match(html, />Comercial<\/p>[\s\S]*?>Pipeline<\/span>[\s\S]*?>Gestão<\/p>[\s\S]*?>Calculadora<\/span>/)
  assert.doesNotMatch(html, />Conversas<\/span>/)
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1)
  for (const label of ['Busca global', 'Novo contato', 'Exportar dados']) {
    assert.ok(html.includes(`aria-label="${label}"`), label)
  }
  assert.doesNotMatch(html, /Calculadora de valores|Calculadora externa/)
})

test('commercial proposal navigation requires the enabled capability', () => {
  assert.doesNotMatch(render('crm', 'overview'), />Propostas e contratos<\/span>/)
  assert.match(render('crm', 'proposals', true), /aria-current="page"[^>]*>.*?<span>Propostas e contratos<\/span>/)
})

test('Growth navigation requires the enabled capability and stays in CRM', () => {
  assert.doesNotMatch(render('crm', 'overview'), />Growth<\/span>/)
  assert.match(render('crm', 'growth', false, undefined, true), /aria-current="page"[^>]*>.*?<span>Growth<\/span>/)
  assert.doesNotMatch(render('personal', 'personal-projects', false, undefined, true), />Growth<\/span>/)
})

test('Beta workspace shows only allowed views and responds to revocation', () => {
  const features = Object.fromEntries([
    'beta.dashboard','crm.basic','beta.finance','beta.agenda','commercial.contracts',
    'commercial.calculator','commercial.proposals','tasks.basic',
  ].map(key=>[key,{allowed:true}]))
  const visible=view=>navigation.betaViewAllowed(view,features)
  const html=renderToStaticMarkup(createElement(AppSidebar,{
    space:'crm',activeView:'overview',commercialEnabled:true,growthEnabled:true,viewAllowed:visible,
    pendingReminders:0,onChange:noop,onSpace:noop,
  }))
  for(const title of ['Visão geral','Clientes','Calculadora','Propostas e contratos']) assert.ok(html.includes('>'+title+'</span>'))
  assert.doesNotMatch(html, />Pipeline<|>Growth<|>Busca Lead<|>Indicadores<|Meu plano|Abelha Admin/)
  features['commercial.proposals'].allowed=false
  assert.equal(visible('proposals'),false)
  assert.equal(visible('quote-models'),true)
})

test('the platform administration entry requires a server-authorized navigation callback', () => {
  assert.doesNotMatch(render('crm', 'overview', true), /Abelha Admin/)
  assert.match(render('crm', 'overview', false, noop), />Abelha Admin<\/span>/)
  assert.match(render('personal', 'personal-settings', false, noop), />Abelha Admin<\/span>/)
})

test('plan names and platform status never grant a feature without its effective entitlement', () => {
  assert.deepEqual(commercialPermissions(), { calculator: false, proposals: false, contracts: false, conversion: false })
  assert.deepEqual(commercialPermissions({
    platformAdmin: true,
    plan: { code: 'pro' },
    features: { [commercialFeatures.calculator]: { allowed: true }, [commercialFeatures.proposals]: { allowed: false } },
  }), { calculator: true, proposals: false, contracts: false, conversion: false })
})

test('Personal reuses the sidebar with its own sections and the shared controls', () => {
  const html = render('personal', 'personal-projects')
  assert.match(html, /<aside\b[\s\S]+<\/aside>$/)
  for (const { label } of navigation.PERSONAL_NAVIGATION) assert.ok(html.includes(`>${label}</span>`), label)
  assert.match(html.match(/<button[^>]+aria-current="page"[^>]*>.*?<\/button>/)?.[0] ?? '', /<span>Projetos<\/span>/)
  assert.match(html, />Assinaturas<\/span>/)
  assert.doesNotMatch(html, />Projetos e tarefas<\/span>|>Revisão semanal<\/span>|>Preços<\/span>|aria-label="Busca global"/)
  assert.match(html, /Ativar tema claro/)
  assert.match(html, /aria-label="Abrir notificações"/)
})
