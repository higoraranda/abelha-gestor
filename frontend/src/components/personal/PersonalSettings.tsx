import { useState } from 'react'
import { Bell, Clock3, Download, Moon, Smartphone, Sun, UserRound } from 'lucide-react'
import { api } from '@/lib/api'
import { useRemote } from '@/hooks/useRemote'
import type { PwaState } from '@/hooks/usePwa'
import type { PersonalPreferences, PersonalNotice } from '@/types/personal'
import { ErrorState, LoadingState, EmptyState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { enableDevicePush } from '@/lib/devicePush'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTheme, toggleTheme } from '@/lib/theme'
import { useAuthStore } from '@/store/auth'
import { Link } from 'react-router-dom'
import '@/pages/WorkspaceSettingsPage.css'
import '@/pages/personal/PersonalWorkspace.css'

export function PersonalSettings({pwa,beta=false}:{pwa:PwaState;beta?:boolean}) {
  const remote=useRemote<PersonalPreferences>('/api/v1/personal/preferences')
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [success,setSuccess]=useState('')
  async function togglePush(enable:boolean) {
    if(busy)return;setBusy(true);setError('');setSuccess('')
    try {
      if(!pwa.registration||!('PushManager' in window)||!('Notification' in window))throw new Error('Este navegador não disponibilizou notificações. No iPhone, instale o Abelha na tela inicial e abra pelo ícone.')
      if(enable) {
        if(!remote.data?.push_configured||!remote.data.vapid_public_key)throw new Error('As notificações aguardam configuração do servidor.')
        if(await Notification.requestPermission()!=='granted')throw new Error('Notificações não foram permitidas. Você pode alterar essa preferência nas configurações do navegador.')
        await enableDevicePush(pwa.registration.pushManager,remote.data.vapid_public_key,subscription=>api.post('/api/v1/personal/push-subscriptions',subscription.toJSON()),subscription=>api.delete('/api/v1/personal/push-subscriptions',{endpoint:subscription.endpoint}))
        setSuccess('Notificações ativadas neste dispositivo.')
      } else {
        const subscription=await pwa.registration.pushManager.getSubscription()
        if(subscription) {await api.delete('/api/v1/personal/push-subscriptions',{endpoint:subscription.endpoint});await subscription.unsubscribe()}
        setSuccess('Notificações desativadas neste dispositivo.')
      }
    } catch(error){setError(error instanceof Error?error.message:'Não foi possível configurar notificações.')}finally{setBusy(false)}
  }
  const theme = useTheme()
  const user = useAuthStore(state => state.user)
  return <div className="module-page personal-v203 settings-v202">
    <header className="page-heading"><h1>Preferências</h1></header>
    <div className="settings-v202-grid">
      <aside className="crm-panel settings-v202-profile" aria-label="Conta do Personal">
        <span className="settings-v202-avatar"><UserRound size={27} aria-hidden="true"/></span>
        <strong>{user?.name || 'Minha conta'}</strong>
        {user?.email && <span className="settings-v202-email">{user.email}</span>}
        {user && <span className="settings-v202-session">Sessão ativa</span>}
      </aside>
      <Tabs defaultValue="reminders" className="crm-panel settings-v202-main">
        <TabsList aria-label="Preferências do Personal" className="settings-v202-tabs">
          <TabsTrigger value="reminders"><Clock3 size={16} aria-hidden="true"/> Lembretes</TabsTrigger>
          {!beta && pwa.enabled && <TabsTrigger value="push"><Bell size={16} aria-hidden="true"/> Notificações</TabsTrigger>}
          <TabsTrigger value="appearance"><Sun size={16} aria-hidden="true"/> Aparência</TabsTrigger>
          {pwa.enabled && <TabsTrigger value="installation"><Smartphone size={16} aria-hidden="true"/> Aplicativo</TabsTrigger>}
        </TabsList>
        <TabsContent value="reminders" className="settings-v202-panel">
          {remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : remote.data ?
            <ReminderPreferences preferences={remote.data.preferences}/> : <LoadingState/>}
        </TabsContent>
        {!beta && pwa.enabled && <TabsContent value="push" className="settings-v202-panel">
          <h2>Notificações no dispositivo</h2>
          <p>Os avisos na tela bloqueada mantêm seus valores e projetos privados.</p>
          <div className="settings-v202-actions">
            <button type="button" className="button button-primary" disabled={busy || !remote.data?.push_configured} onClick={() => void togglePush(true)}>Ativar neste dispositivo</button>
            <button type="button" className="button button-secondary" disabled={busy} onClick={() => void togglePush(false)}>Desativar</button>
          </div>
          {remote.error && <ErrorState message={remote.error} retry={remote.reload}/>}
          {remote.data && !remote.data.push_configured && <p>O envio push aguarda configuração. Os avisos internos continuam disponíveis.</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {success && <p className="form-success" role="status">{success}</p>}
        </TabsContent>}
        <TabsContent value="appearance" className="settings-v202-panel">
          <h2>Tema do Abelha</h2>
          <p>O mesmo tema vale para Personal e CRM neste navegador.</p>
          <div role="group" aria-label="Tema" className="settings-v202-choices">
            <button type="button" aria-pressed={theme === 'light'} onClick={() => theme === 'dark' && toggleTheme()}><Sun size={19} aria-hidden="true"/> Claro</button>
            <button type="button" aria-pressed={theme === 'dark'} onClick={() => theme === 'light' && toggleTheme()}><Moon size={19} aria-hidden="true"/> Escuro</button>
          </div>
        </TabsContent>
        {pwa.enabled && <TabsContent value="installation" className="settings-v202-panel">
          <h2>Instalar o Abelha</h2>
          {pwa.canInstall
            ? <button type="button" className="button button-primary" onClick={() => void pwa.install()}><Download size={17} aria-hidden="true"/> Instalar Abelha</button>
            : <p>Use a opção de instalação no menu do navegador. No iPhone, abra Compartilhar e selecione Adicionar à Tela de Início.</p>}
          <p>Consultar ou salvar dados pessoais exige conexão.</p>
        </TabsContent>}
      </Tabs>
    </div>
  </div>
}
function ReminderPreferences({preferences}:{preferences:PersonalPreferences['preferences']}) {
  const [morning,setMorning]=useState(preferences.morning_time?.slice(0,5)||'')
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [success,setSuccess]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');setSuccess('');try{await api.patch('/api/v1/personal/preferences',{morning_time:morning||null});setSuccess('Horário salvo.')}catch(error){setError(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
  return <section><h2>Lembrete diário da fatura</h2><p className="page-subtitle">Horário de Brasília. Deixe o campo em branco para desativar.</p><form className="crm-form" onSubmit={save}><label>Lembrar da fatura todos os dias<input type="time" value={morning} onChange={e=>setMorning(e.target.value)}/></label><button className="button button-primary" disabled={busy}>{busy?'Salvando…':'Salvar horário'}</button>{error&&<p className="form-error" role="alert">{error}</p>}{success&&<p className="form-success" role="status">{success}</p>}</form><div className="settings-v202-actions"><Link className="text-button" to="/?space=personal&view=personal-finance&section=goals">Ajustar metas e orçamento</Link></div></section>
}
export function PersonalNotifications({onClose,onOpen}:{onClose:()=>void;onOpen:(url:string)=>void}) {
  const remote=useRemote<PersonalNotice[]>('/api/v1/personal/notifications');const [error,setError]=useState('');const [busy,setBusy]=useState<string|null>(null)
  async function update(id:string,body:unknown){setBusy(id);setError('');try{await api.patch('/api/v1/personal/notifications/'+id,body)}catch(error){setError(error instanceof Error?error.message:'Não foi possível atualizar.')}finally{setBusy(null)}}
  return <Modal title="Avisos do Personal" description="Atualizações da sua organização pessoal, separadas dos avisos comerciais." onClose={onClose}>{error&&<p className="form-error" role="alert">{error}</p>}{remote.loading?<LoadingState/>:remote.error?<ErrorState message={remote.error} retry={remote.reload}/>:!remote.data?.length?<EmptyState title="Tudo acompanhado" text="Os avisos aparecerão aqui quando seus registros precisarem de atenção."/>:remote.data.map(notice=><article className={'notice-row'+(!notice.read_at?' is-unread':'')} key={notice.id}><button className="text-button" onClick={()=>{onOpen(notice.url);onClose()}}><strong>{notice.title}</strong><small>{notice.detail}</small></button><div className="notice-actions"><button disabled={busy===notice.id} onClick={()=>void update(notice.id,{read:!notice.read_at})}>{notice.read_at?'Não lida':'Marcar lida'}</button><button disabled={busy===notice.id} onClick={()=>void update(notice.id,{dismissed:true})}>Descartar</button></div></article>)}</Modal>
}
