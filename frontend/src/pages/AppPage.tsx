import { lazy, useEffect, useState } from 'react'
import AreaContent from '@/components/ui/AreaContent'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { logout } from '@/lib/auth'
import { useAuthStore } from '@/store/auth'
import { personalAccess } from '@/lib/personalAccess'
import { useRemote } from '@/hooks/useRemote'
import type { Client, Reminder } from '@/types'
import type { Notice } from '@/types/crm'
import AppSidebar from '@/components/layout/AppSidebar'
import { Toaster } from '@/components/ui/sonner'
import { betaViewAllowed, resolveNavigation, type AppView, type AppSpace } from '@/lib/navigation'
import { usePwa } from '@/hooks/usePwa'
import type { PersonalNotice } from '@/types/personal'
import { PersonalNotifications, PersonalSettings } from '@/components/personal/PersonalSettings'
import PersonalHome from './personal/PersonalHome'
import AccountInvites from '@/components/personal/AccountInvites'
import QuoteModelsPage from './LazyQuoteModelsPage'
import { api } from '@/lib/api'
import { commercialPermissions } from '@/lib/saas'
import { useSaasAccess } from '@/hooks/useSaasAccess'
import AccountPlan from '@/components/commercial/AccountPlan'
import { SearchPanel, NotificationsPanel, ExportPanel } from '@/components/layout/GlobalPanels'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import NewClientModal from '@/components/clients/NewClientModal'
import DashboardPage from './DashboardPage'
import WorkspaceSettingsPage from './WorkspaceSettingsPage'
import ClientsPage from './ClientsPage'
import TasksPage from './TasksPage'
import PipelinePage from './PipelinePage'
import { growthTools, type GrowthTool } from './growthTypes'
const PersonalProjects = lazy(() => import('./personal/PersonalProjects'))
const PersonalFinance = lazy(() => import('./personal/PersonalFinance'))
const PersonalSubscriptions = lazy(() => import('./personal/PersonalSubscriptions'))
const GrowthPage = lazy(() => import('./GrowthPage'))
const LeadsPage = lazy(() => import('./LeadsPage'))
const ReportsPage = lazy(() => import('./ReportsPage'))
const FinancePage = lazy(() => import('./FinancePage'))
const AgendaPage = lazy(() => import('./AgendaPage'))
const CommercialProposalsPage = lazy(() => import('./CommercialProposalsPage'))
const CommercialProjectPage = lazy(() => import('./CommercialProjectPage'))

export default function AppPage() {
  const navigate=useNavigate();const [params,setParams]=useSearchParams();const clearAuth=useAuthStore(state=>state.clearAuth)
  const {space,view}=resolveNavigation(params.get('space'),params.get('view'));const record=params.get('record')||undefined;const contract=params.get('contract')||undefined
  const pwa=usePwa()
  const user=useAuthStore(state=>state.user)
  const isOwner=user?.role==='owner'
  const beta=user?.betaTester===true
  const saas=useSaasAccess((isOwner || beta) && !personalAccess)
  const access=saas.data
  const permissions=commercialPermissions(access)
  const allowed=(target:AppView)=>!beta || betaViewAllowed(target,access?.features)
  const commercialEnabled=beta?allowed('proposals'):permissions.proposals || access?.commercialHistory===true
  const canOpenCommercialProjects=commercialEnabled&&(!beta||permissions.conversion)
  const canQuoteForClient=permissions.calculator && allowed('clients') && allowed('quote-models')
  const canCreateProposal=permissions.proposals && (!beta || commercialEnabled && allowed('clients'))
  const betaCrmNotices=allowed('overview') && allowed('deliveries')
  const canUseCrmTools=allowed('clients') && allowed('deliveries')
  const betaPersonalNotices=allowed('personal-finance') || allowed('personal-subscriptions')
  const showNotices=!beta || (space==='crm'?betaCrmNotices:betaPersonalNotices)
  const commercialProject=params.get('commercialProject')
  const quoteLead=params.get('lead')||undefined
  const opportunity=params.get('opportunity')||undefined
  const pipelineOpportunity=params.get('pipelineOpportunity')||undefined
  const clientContext=params.get('client')||undefined
  const growthProfile=params.get('profile')||undefined
  const growthTool=growthTools.find(tool=>tool===params.get('growthTool'))
  const growthEnabled=isOwner && !!access?.plan && access.plan.code!=='free' && access.features['crm.basic']?.allowed===true && access.features['growth.outreach']?.allowed===true
  const taskProject=params.get('project')||undefined
  const tasksSection=params.get('section')==='tasks'
  const modelLibrary=params.get('settings')==='models'
  const [panel,setPanel]=useState<'search'|'notifications'|'export'|'plan'|null>(null);const [showClient,setShowClient]=useState(false)
  const agendaVisible=view==='agenda'&&allowed('agenda')
  const clients=useRemote<Client[]>(agendaVisible?'/api/v1/clients?limit=100':null);const reminders=useRemote<Reminder[]>(agendaVisible?'/api/v1/reminders':null);const notices=useRemote<Notice[]>(space==='crm'&&showNotices?'/api/v1/crm/notifications':null)
  const personalNotices=useRemote<PersonalNotice[]>(space==='personal'&&showNotices?'/api/v1/personal/notifications':null)
  const reloadCrmNotices=notices.reload;const reloadPersonalNotices=personalNotices.reload
  useEffect(()=>{const timer=window.setInterval(()=>{if(navigator.onLine){if(space==='crm')reloadCrmNotices();else reloadPersonalNotices()}},60000);return()=>window.clearInterval(timer)},[space,reloadCrmNotices,reloadPersonalNotices])
  useEffect(()=>{function search(event:KeyboardEvent){if(canUseCrmTools&&space==='crm'&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!event.isComposing){event.preventDefault();setPanel('search')}}window.addEventListener('keydown',search);return()=>window.removeEventListener('keydown',search)},[space,canUseCrmTools])
  function open(next:AppView,id?:string,contractId?:string){const nextParams:Record<string,string>={view:next};if(next.startsWith('personal-'))nextParams.space='personal';if(id)nextParams.record=id;if(contractId)nextParams.contract=contractId;setParams(nextParams)}
  function openGrowth(id?:string,tool?:GrowthTool,lead?:string,profile?:string){
    setParams({view:'growth',...(id?{record:id}:{}),...(tool?{growthTool:tool}:{}),...(lead?{lead}:{}),...(profile?{profile}:{})})
  }
  function openClientProposals(id:string) { setParams({view:'proposals',client:id}) }
  function openClientQuote(id:string) { setParams({view:'quote-models',client:id}) }
  function changeSpace(next:AppSpace){setPanel(null);open(next==='personal'?'personal-overview':'overview')}
  async function signOut(){try{
    try{if('serviceWorker' in navigator){const registration=await navigator.serviceWorker.getRegistration();const subscription=await registration?.pushManager?.getSubscription();if(subscription){try{await api.delete('/api/v1/personal/push-subscriptions',{endpoint:subscription.endpoint})}catch{/* Browser revocation still prevents further delivery to this subscription. */}await subscription.unsubscribe()}}}catch{/* Push failures must not prevent the existing sign-out flow. */}
    await logout()
  }finally{clearAuth();navigate('/login',{replace:true})}}
  let content:React.ReactNode
  if(beta&&saas.loading&&!access)content=<LoadingState/>
  else if(beta&&saas.error&&!access)content=<ErrorState retry={saas.reload} message={saas.error}/>
  else if(!allowed(view)||beta&&((view==='quote-models'&&(quoteLead||opportunity||pipelineOpportunity&&!allowed('pipeline')||clientContext&&!allowed('clients'))) || (view==='proposals'&&commercialProject&&!permissions.conversion)))content=<section className="module-page"><h1>Acesso restrito</h1><p>Este recurso não está disponível para sua conta.</p></section>
  else if(view==='personal-overview')content=<PersonalHome onOpen={open} onNotices={showNotices?()=>setPanel('notifications'):undefined} canProjects={allowed('personal-projects')} canFinance={allowed('personal-finance')} canSubscriptions={allowed('personal-subscriptions')}/>
  else if(view==='personal-projects')content=<PersonalProjects beta={beta} key={record} focusId={record} onOpen={id=>open('personal-projects',id)}/>
  else if(view==='personal-finance')content=<PersonalFinance/>
  else if(view==='personal-subscriptions')content=<PersonalSubscriptions/>
  else if(view==='personal-settings')content=<><PersonalSettings pwa={pwa} beta={beta}/>{isOwner&&<AccountInvites/>}</>
  else if(view==='growth')content=saas.loading&&!access?<LoadingState/>:saas.error?<ErrorState retry={saas.reload} message={saas.error}/>:
    !growthEnabled?<section className="module-page"><h1>Abelha Growth</h1><p>O Growth está indisponível para esta conta.</p></section>:
    <GrowthPage record={record} initialLead={quoteLead} initialProfile={growthProfile} initialTool={growthTool} onOpportunity={openGrowth} onPipeline={id=>open('pipeline',id)}
      onAgenda={id=>open('agenda',id)} onClient={id=>open('clients',id)} onSearch={id=>setParams(id?{view:'leads',profile:id}:{view:'leads'})}
      onProposal={commercialEnabled?id=>open('proposals',id):undefined} canPropose={permissions.proposals}
      onQuote={permissions.calculator?id=>setParams({view:'quote-models',opportunity:id}):undefined}/>
  else if(view==='leads')content=<LeadsPage key={growthProfile} growthProfile={growthEnabled?growthProfile:undefined} onClient={id=>open('clients',id)}
    onGrowth={growthEnabled?(client,lead)=>setParams(growthProfile?{view:'pipeline',client,lead,profile:growthProfile}:{view:'pipeline',client,lead}):undefined}
    onQuote={permissions.calculator ? id=>setParams({view:'quote-models',lead:id}) : undefined}/>
  else if(view==='quote-models')content=saas.loading&&!access?<LoadingState/>:
    <QuoteModelsPage key={modelLibrary?'model-library':record||pipelineOpportunity||opportunity||quoteLead||clientContext||view} hideLegacy={beta} initialLibrary={modelLibrary}
      opportunityId={!pipelineOpportunity?opportunity:undefined} pipelineOpportunityId={pipelineOpportunity} clientId={!opportunity&&!quoteLead?clientContext:undefined}
      capability={permissions.calculator} draftId={permissions.proposals ? record : null} leadId={record||pipelineOpportunity ? undefined : quoteLead}
      planName={beta?undefined:access?.plan?.name} proposalsEnabled={canCreateProposal} onProposal={id=>open('proposals',id)}/>
  else if(view==='proposals')content=saas.loading&&!access?<LoadingState/>:
    saas.error?<ErrorState message={saas.error} retry={saas.reload}/>:
    !commercialEnabled?<section className="module-page"><header className="page-heading"><h1>Propostas</h1></header>
      <p className="personal-banner">Premium · Publique propostas interativas e acompanhe a decisão do cliente. Este recurso está indisponível para a sua conta.</p>
      {access && <button type="button" className="button button-secondary" onClick={()=>setPanel('plan')}>Ver meu plano</button>}
    </section>:
    commercialProject?<CommercialProjectPage key={commercialProject} id={commercialProject}
      onProposal={id=>open('proposals',id)} onProject={allowed('personal-projects')?()=>open('personal-projects',commercialProject):undefined}
      onTasks={allowed('deliveries')?id=>setParams({view:'deliveries',project:commercialProject,...(id?{record:id}:{})}):undefined}
      onDirectory={allowed('deliveries')&&canOpenCommercialProjects?()=>open('deliveries'):undefined}
      onFinance={allowed('finance')?id=>open('finance',id):undefined}
      canManageTasks={allowed('deliveries')&&permissions.conversion}/>:
    <CommercialProposalsPage proposalId={record} clientId={clientContext} permissions={permissions}
      onOpen={id=>clientContext?setParams({view:'proposals',client:clientContext,...(id?{record:id}:{})}):open('proposals',id)}
      onQuote={id=>!id&&clientContext?openClientQuote(clientContext):open('quote-models',id)}
      onClient={allowed('clients')?id=>open('clients',id):undefined}
      onProject={id=>setParams({view:'proposals',commercialProject:id})}/>
  else if(view==='settings')content=<WorkspaceSettingsPage name={user?.name} email={user?.email} pwa={pwa} onSignOut={personalAccess?undefined:signOut}
    onNotifications={showNotices?()=>{setPanel('notifications');notices.reload()}:undefined} unreadNotices={notices.data?.filter(n=>!n.read).length}
    onModels={permissions.calculator&&allowed('quote-models')?()=>setParams({view:'quote-models',settings:'models'}):undefined}
    onPlan={!beta&&access?.plan?()=>setPanel('plan'):undefined}/>
  else if(view==='overview')content=<DashboardPage name={user?.name?.split(' ')[0]} onOpenClients={id=>open('clients',id)} onOpenFinance={()=>open('finance')} onOpenReminders={id=>open('agenda',id)} onOpenPipeline={allowed('pipeline')?id=>open('pipeline',id):undefined}
    onOpenTasks={allowed('deliveries')?id=>id?open('deliveries',id):setParams({view:'deliveries',section:'tasks'}):undefined}
    onOpenProjects={allowed('deliveries')&&canOpenCommercialProjects?()=>open('deliveries'):undefined}/>
  else if(view==='clients')content=<ClientsPage key={(record||'')+(contract||'')} focusId={record} focusContractId={contract} onOpenTasks={allowed('deliveries')?id=>open('deliveries',undefined,id):undefined}
    onOpenPipeline={allowed('pipeline')?id=>setParams({view:'pipeline',client:id}):undefined}
    onQuote={canQuoteForClient?openClientQuote:undefined}
    onOpenProposals={commercialEnabled?openClientProposals:undefined}
    onOpenProposal={commercialEnabled?id=>open('proposals',id):undefined}
    onOpenCommercialProject={canOpenCommercialProjects?id=>setParams({view:'proposals',commercialProject:id}):undefined}
    canUseRelationships={!beta||allowed('agenda')}
    onOpenAgenda={allowed('agenda')?id=>open('agenda',id):undefined}
    onOpenFinance={allowed('finance')?id=>open('finance',id):undefined}
    onCloseProfile={record?()=>open('clients'):undefined}/>
  else if(view==='deliveries')content=<TasksPage key={(record||'')+(contract||'')+(taskProject||'')+(tasksSection?'tasks':'projects')} focusId={record} contractId={contract} projectId={taskProject}
    initialView={tasksSection?'tasks':'projects'} canManage={!taskProject||permissions.conversion}
    onOpenProject={canOpenCommercialProjects?id=>setParams({view:'proposals',commercialProject:id}):undefined}
    onDirectory={canOpenCommercialProjects&&(record||contract||taskProject||tasksSection)?()=>open('deliveries'):undefined}
    onOpenProposals={commercialEnabled?()=>open('proposals'):undefined}/>
  else if(view==='pipeline')content=<PipelinePage key={record||params.get('client')} focusId={record} initialClient={params.get('client')||undefined} onClearClient={()=>open('pipeline')}
    onGrowth={growthEnabled?id=>openGrowth(id,undefined,quoteLead,growthProfile):undefined}
    onQuote={canQuoteForClient&&canCreateProposal?deal=>setParams({view:'quote-models',pipelineOpportunity:deal.id}):undefined}
    onClient={allowed('clients')?id=>open('clients',id):undefined}
    onProposals={commercialEnabled?openClientProposals:undefined}
    onAgenda={allowed('agenda')&&allowed('clients')?id=>open('agenda',id):undefined}/>
  else if(view==='reports')content=<ReportsPage/>
  else if(view==='finance')content=<FinancePage key={record} focusId={record} onOpenClient={allowed('clients')?(id,contractId)=>open('clients',id,contractId):undefined}/>
  else content=(clients.loading&&!clients.data)||(reminders.loading&&!reminders.data)?<LoadingState/>:clients.error||reminders.error?<ErrorState message={clients.error||reminders.error||''} retry={()=>{clients.reload();reminders.reload()}}/>:<AgendaPage key={record} focusId={record} clients={clients.data||[]} reminders={reminders.data||[]} onRemindersChange={reminders.reload}
    onGrowth={growthEnabled?id=>openGrowth(id,'Acompanhamento'):undefined}/>
  return <div className="app-shell" data-pwa-worker={pwa.registration?.active?.state}><a className="skip-link" href="#main">Ir para o conteúdo</a><AppSidebar accountName={user?.name} space={space} onSpace={changeSpace} activeView={view} onChange={next=>open(next)} commercialEnabled={commercialEnabled} growthEnabled={growthEnabled} pendingReminders={space==='crm'?notices.data?.filter(n=>!n.read).length||0:personalNotices.data?.filter(n=>!n.read_at).length||0} onLogout={personalAccess?undefined:signOut} viewAllowed={beta?allowed:undefined} onSearch={canUseCrmTools?()=>setPanel('search'):undefined} onNotifications={showNotices?()=>{setPanel('notifications');if(space==='crm')notices.reload();else personalNotices.reload()}:undefined} onExport={canUseCrmTools?()=>setPanel('export'):undefined} onCreate={view!=='clients'&&allowed('clients')?()=>setShowClient(true):undefined} onAdmin={access?.platformAdmin===true?()=>navigate('/admin'):undefined} onPlan={!beta&&access?.plan?()=>setPanel('plan'):undefined}/><main className="app-main" id="main"><Toaster/><div className="app-view" data-workspace-view={view === 'overview' ? undefined : view}>{!pwa.online&&<p className="personal-banner" role="status">Você está offline. Reconecte para consultar ou salvar dados. Nenhuma gravação será enviada em segundo plano.</p>}{pwa.waiting&&<div className="personal-banner" role="status"><span>Uma atualização está disponível. Salve seu trabalho antes de recarregar.</span><button className="button button-secondary" onClick={pwa.update}>Atualizar e recarregar</button></div>}{pwa.failure&&<p className="personal-banner" role="status">{pwa.failure}</p>}<AreaContent key={view}>{content}</AreaContent></div></main>
    {showClient&&allowed('clients')&&<NewClientModal onClose={()=>setShowClient(false)} onCreate={client=>{setShowClient(false);open('clients',client.id)}}/>}
    {panel==='search'&&canUseCrmTools&&<SearchPanel pipeline={allowed('pipeline')} onClose={()=>setPanel(null)} onOpen={open}/>}
    {panel==='notifications'&&showNotices&&(space==='personal'?<PersonalNotifications onClose={()=>setPanel(null)} onOpen={url=>navigate(url)}/>:<NotificationsPanel notices={notices.data||[]} loading={notices.loading} error={notices.error} reload={notices.reload} onClose={()=>setPanel(null)} onOpen={open}/>)}
    {panel==='export'&&canUseCrmTools&&<ExportPanel pipeline={allowed('pipeline')} onClose={()=>setPanel(null)}/>}
    {panel==='plan'&&access?.plan&&<AccountPlan access={access} onClose={()=>setPanel(null)}/>}
  </div>
}
