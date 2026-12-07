export type AppSpace = 'crm' | 'personal'
export type PersonalView = 'personal-overview' | 'personal-projects' | 'personal-finance' | 'personal-subscriptions' | 'personal-settings'
export type AppView = 'overview' | 'clients' | 'deliveries' | 'pipeline' | 'finance' | 'agenda' | 'reports' | 'growth' | 'leads' | 'quote-models' | 'proposals' | PersonalView
export const NAVIGATION: { id: AppView; label: string }[] = [
  { id: 'overview', label: 'Visão geral' }, { id: 'clients', label: 'Clientes' },
  { id: 'pipeline', label: 'Pipeline' }, { id: 'leads', label: 'Busca Lead' }, { id: 'growth', label: 'Growth' },
  { id: 'quote-models', label: 'Calculadora' }, { id: 'proposals', label: 'Propostas e contratos' },
  { id: 'deliveries', label: 'Projetos e tarefas' }, { id: 'agenda', label: 'Agenda' },
  { id: 'finance', label: 'Financeiro' }, { id: 'reports', label: 'Indicadores' },
]
export const PERSONAL_NAVIGATION: {id: PersonalView;label:string}[] = [
  {id:'personal-overview',label:'Meu dia'},{id:'personal-projects',label:'Projetos'},
  {id:'personal-finance',label:'Faturas e metas'},{id:'personal-subscriptions',label:'Assinaturas'},
  {id:'personal-settings',label:'Preferências'},
]
const betaWorkspace: Partial<Record<AppView,string[]>> = {
  overview:['beta.dashboard','crm.basic','beta.finance','beta.agenda','commercial.contracts'],
  clients:['crm.basic','commercial.contracts','beta.finance','beta.agenda'],
  deliveries:['tasks.basic','commercial.contracts'],
  pipeline:['beta.pipeline','crm.basic','commercial.contracts'],
  finance:['beta.finance'],
  agenda:['beta.agenda','crm.basic','commercial.contracts','beta.finance'],
  'quote-models':['commercial.calculator'],
  proposals:['commercial.proposals','commercial.contracts'],
  'personal-overview':['projects.basic','beta.personal_finance','beta.subscriptions'],
  'personal-projects':['projects.basic'],
  'personal-finance':['beta.personal_finance'],
  'personal-subscriptions':['beta.subscriptions'],
  'personal-settings':['beta.personal_finance'],
}

export function betaViewAllowed(view: AppView, features?: Record<string,{allowed:boolean}>) {
  const permitted = (key:string) => features?.[key]?.allowed===true
  const keys = betaWorkspace[view]
  return view==='personal-overview' ? keys?.some(permitted)===true : keys?.every(permitted)===true
}
export function resolveNavigation(space:string|null,requested:string|null):{space:AppSpace;view:AppView} {
  if(space==='personal'||requested?.startsWith('personal-'))return {space:'personal',view:PERSONAL_NAVIGATION.some(item=>item.id===requested)?requested as PersonalView:'personal-overview'}
  if(requested==='templates')return {space:'crm',view:'quote-models'}
  return {space:'crm',view:NAVIGATION.some(item=>item.id===requested)?requested as AppView:'overview'}
}
