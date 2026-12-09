import { Bell, Calculator, Download, KeyRound, LogOut, MonitorSmartphone, Moon, Sun, UserRound, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTheme, toggleTheme } from '@/lib/theme'
import type { PwaState } from '@/hooks/usePwa'
import './WorkspaceSettingsPage.css'

interface Props {
  name?: string | null
  email?: string | null
  pwa: PwaState
  onSignOut?: () => void
  onNotifications?: () => void
  unreadNotices?: number
  onModels?: () => void
  onPlan?: () => void
}

export default function WorkspaceSettingsPage({ name, email, pwa, onSignOut, onNotifications, unreadNotices, onModels, onPlan }: Props) {
  const theme = useTheme()
  return <div className="module-page settings-v202">
    <header className="page-heading"><h1>Configurações</h1></header>
    <div className="settings-v202-grid">
      <aside className="crm-panel settings-v202-profile" aria-label="Conta do CRM">
        <span className="settings-v202-avatar" aria-hidden="true">{name?.trim() ? name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() : <UserRound size={27}/>}</span>
        <strong>{name || 'Minha conta'}</strong>
        {email && <span className="settings-v202-email">{email}</span>}
        <div className="settings-profile-status">
          <span className="settings-v202-session">{onSignOut ? 'Sessão ativa' : 'Acesso local'}</span>
          {unreadNotices !== undefined && <span>{unreadNotices} {unreadNotices === 1 ? 'aviso não lido' : 'avisos não lidos'}</span>}
        </div>
      </aside>
      <Tabs defaultValue="profile" className="crm-panel settings-v202-main">
        <TabsList aria-label="Preferências do CRM" className="settings-v202-tabs">
          <TabsTrigger value="profile"><UserRound size={16} aria-hidden="true" /> Perfil</TabsTrigger>
          <TabsTrigger value="appearance"><Sun size={16} aria-hidden="true" /> Aparência</TabsTrigger>
          {onSignOut && <TabsTrigger value="security"><KeyRound size={16} aria-hidden="true" /> Segurança</TabsTrigger>}
          {onNotifications && <TabsTrigger value="notices"><Bell size={16} aria-hidden="true" /> Notificações</TabsTrigger>}
          {(onModels || onPlan) && <TabsTrigger value="commercial"><Calculator size={16} aria-hidden="true" /> Comercial</TabsTrigger>}
          {pwa.enabled && <TabsTrigger value="installation"><MonitorSmartphone size={16} aria-hidden="true" /> Aplicativo</TabsTrigger>}
        </TabsList>

        <TabsContent value="profile" className="settings-v202-panel">
          <h2>Dados da conta</h2>
          <dl className="settings-v202-data">
            {name && <div><dt>Nome</dt><dd>{name}</dd></div>}
            {email && <div><dt>E-mail</dt><dd>{email}</dd></div>}
            {!name && !email && <div><dt>Acesso</dt><dd>Local</dd></div>}
          </dl>
        </TabsContent>

        <TabsContent value="appearance" className="settings-v202-panel">
          <h2>Tema</h2>
          <p>O tema selecionado é mantido neste navegador.</p>
          <div role="group" aria-label="Tema" className="settings-v202-choices">
            <button type="button" aria-pressed={theme === 'light'} onClick={() => theme === 'dark' && toggleTheme()}><Sun size={19} aria-hidden="true" /> Claro</button>
            <button type="button" aria-pressed={theme === 'dark'} onClick={() => theme === 'light' && toggleTheme()}><Moon size={19} aria-hidden="true" /> Escuro</button>
          </div>
        </TabsContent>

        {onSignOut && <TabsContent value="security" className="settings-v202-panel">
          <h2>Senha e sessão</h2>
          <p>Use a recuperação pelo e-mail cadastrado para redefinir sua senha.</p>
          <div className="settings-v202-actions">
            <Link className="button button-secondary" to="/redefinir-senha"><KeyRound size={16} aria-hidden="true" /> Redefinir senha</Link>
            <button type="button" className="button button-secondary" onClick={onSignOut}><LogOut size={16} aria-hidden="true" /> Sair da conta</button>
          </div>
        </TabsContent>}

        {onNotifications && <TabsContent value="notices" className="settings-v202-panel">
          <h2>Avisos comerciais</h2>
          <p>Consulte compromissos de hoje, ações pendentes, tarefas e cobranças em atraso.</p>
          {unreadNotices !== undefined && <span className="settings-v202-session">{unreadNotices} {unreadNotices === 1 ? 'aviso não lido' : 'avisos não lidos'}</span>}
          <div className="settings-v202-actions"><button type="button" className="button button-primary" onClick={onNotifications}><Bell size={16} aria-hidden="true" /> Ver avisos do CRM</button></div>
        </TabsContent>}

        {(onModels || onPlan) && <TabsContent value="commercial" className="settings-v202-panel">
          <h2>Preferências comerciais</h2>
          <div className="settings-v202-actions">
            {onModels && <button type="button" className="button button-secondary" onClick={onModels}><Calculator size={16} aria-hidden="true" /> Modelos de preço</button>}
            {onPlan && <button type="button" className="button button-secondary" onClick={onPlan}><Wallet size={16} aria-hidden="true" /> Meu plano</button>}
          </div>
        </TabsContent>}

        {pwa.enabled && <TabsContent value="installation" className="settings-v202-panel">
          <h2>Instalar o Abelha</h2>
          {pwa.canInstall
            ? <button type="button" className="button button-primary" onClick={() => void pwa.install()}><Download size={17} aria-hidden="true" /> Instalar Abelha</button>
            : <p>Use a opção de instalação no menu do navegador. No iPhone, abra Compartilhar e selecione Adicionar à Tela de Início.</p>}
        </TabsContent>}
      </Tabs>
    </div>
  </div>
}
