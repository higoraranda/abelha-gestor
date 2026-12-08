import { useState } from 'react'
import { CalendarDays, Plus, Repeat2 } from 'lucide-react'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { money, civilDate, today } from '@/types/crm'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Subscription, Subscriptions } from './personalData'
import '../DashboardPage.css'
import '../WorkspaceSettingsPage.css'
import './PersonalWorkspace.css'

export default function PersonalSubscriptions() {
  const remote = useRemote<Subscriptions>('/api/v1/personal/subscriptions')
  const [editing, setEditing] = useState<Subscription | 'new' | null>(null)
  const [paying, setPaying] = useState<Subscription | null>(null)
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const data = remote.data
  const subscribed = data?.subscriptions.filter(item => filter === 'all' || item.scope === filter)
  const names = new Map(data?.subscriptions.map(item => [item.id, item.name]))
  const day = today()
  const active = data?.subscriptions.filter(item => item.active) ?? []
  const total = (frequency: Subscription['frequency']) => active
    .filter(item => item.frequency === frequency)
    .reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0) / 100

  async function toggle(item: Subscription) {
    if (busy) return
    setBusy(item.id)
    setError('')
    try {
      await api.patch('/api/v1/personal/subscriptions/' + item.id, { active: !item.active })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Conta não encontrada/, 'Assinatura não encontrada') : 'Não foi possível atualizar.')
    } finally {
      setBusy('')
    }
  }

  return <div className="module-page overview-v202 personal-v203 personal-subscriptions">
    <header className="page-heading">
      <h1>Assinaturas</h1>
      <button className="button button-primary" onClick={() => setEditing('new')}><Plus size={17} aria-hidden="true"/> Nova assinatura</button>
    </header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {remote.loading && !data ? <LoadingState/> : remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : data && <>
      <section className="overview-metrics personal-summary" aria-label="Valores recorrentes das assinaturas ativas">
        <article className="overview-metric"><span className="overview-metric-icon"><Repeat2 size={17} aria-hidden="true"/></span><div>
          <span>Recorrências mensais</span><strong>{money(total('monthly'))}</strong><small>Contratadas por mês</small>
        </div></article>
        <article className="overview-metric"><span className="overview-metric-icon"><CalendarDays size={17} aria-hidden="true"/></span><div>
          <span>Recorrências anuais</span><strong>{money(total('yearly'))}</strong><small>Contratadas por ano</small>
        </div></article>
        <article className="overview-metric"><span className="overview-metric-icon"><CalendarDays size={17} aria-hidden="true"/></span><div>
          <span>Previsão anual total</span><strong>{money(data.annual)}</strong><small>{money(data.monthly)} por mês, em média</small>
        </div></article>
      </section>
      <Tabs defaultValue="list" className="personal-finance-tabs">
        <TabsList className="settings-v202-tabs personal-module-tabs" aria-label="Assinaturas e histórico">
          <TabsTrigger value="list">Compromissos</TabsTrigger>
          <TabsTrigger value="payments">Pagamentos confirmados</TabsTrigger>
          <TabsTrigger value="changes">Alterações de preço</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="crm-panel personal-section">
          <header className="personal-row">
            <h2>Serviços recorrentes</h2>
            <div className="crm-toolbar"><label>Uso
              <select value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">Pessoal e profissional</option><option value="personal">Pessoal</option><option value="professional">Profissional</option>
              </select>
            </label></div>
          </header>
          {subscribed?.length ? <ul className="personal-subscription-list">{subscribed.map(item => <li key={item.id}>
            <div className="personal-subscription-identity">
              <h3>{item.name}</h3>
              <p>{item.scope === 'personal' ? 'Pessoal' : 'Profissional'}{item.category && ' · ' + item.category}</p>
              {item.notes && <p>{item.notes}</p>}
              {item.payment_method && <p>Pagamento · {item.payment_method}</p>}
            </div>
            <div className="personal-subscription-value"><strong>{money(Number(item.amount))}</strong><small>{item.frequency === 'monthly' ? 'Mensal' : 'Anual'}</small></div>
            <div className="personal-subscription-value"><time dateTime={item.due_on.slice(0, 10)}>{civilDate(item.due_on)}</time>
              <small>{item.active && item.due_on.slice(0, 10) < day ? 'Vencida' : 'Próximo vencimento'}</small>
            </div>
            <span className={item.active ? 'status-pill personal-status-active' : 'status-pill'}>{item.active ? 'Ativa' : 'Pausada'}</span>
            <div className="personal-subscription-actions">
              <button type="button" className="button button-secondary" disabled={!item.active} onClick={() => setPaying(item)}>Confirmar pagamento</button>
              <button type="button" className="text-button" onClick={() => setEditing(item)}>Atualizar valor</button>
              <button type="button" className="text-button" disabled={!!busy} onClick={() => void toggle(item)}>{item.active ? 'Pausar' : 'Retomar'}</button>
            </div>
          </li>)}</ul> : <EmptyState title={filter === 'all' ? 'Nenhuma assinatura cadastrada' : 'Nenhuma assinatura neste filtro'} text="Cadastre seus serviços recorrentes para acompanhar os próximos vencimentos."/>}
        </TabsContent>
        <TabsContent value="payments" className="crm-panel personal-section">
          <h2>Pagamentos confirmados</h2>
          {data.payments.length ? <div className="personal-table-wrap" tabIndex={0} role="region" aria-label="Histórico de pagamentos">
            <table className="personal-table"><thead><tr><th scope="col">Assinatura</th><th scope="col">Vencimento</th><th scope="col">Pago em</th><th scope="col">Valor</th></tr></thead>
              <tbody>{data.payments.map(item => <tr key={item.id}><td>{names.get(item.subscription_id) ?? 'Assinatura'}</td><td>{civilDate(item.due_on)}</td><td>{civilDate(item.paid_on)}</td><td>{money(Number(item.amount))}</td></tr>)}</tbody>
            </table>
          </div> : <EmptyState title="Nenhum pagamento confirmado" text="Os pagamentos registrados aparecem neste histórico."/>}
        </TabsContent>
        <TabsContent value="changes" className="crm-panel personal-section">
          <h2>Alterações de preço</h2>
          {data.changes.length ? <div className="personal-table-wrap" tabIndex={0} role="region" aria-label="Histórico de preços">
            <table className="personal-table"><thead><tr><th scope="col">Assinatura</th><th scope="col">Valor anterior</th><th scope="col">Novo valor</th><th scope="col">Data</th></tr></thead>
              <tbody>{data.changes.map(item => <tr key={item.id}><td>{names.get(item.subscription_id) ?? 'Assinatura'}</td><td>{money(Number(item.previous_amount))}</td><td>{money(Number(item.new_amount))}</td><td>{civilDate(item.created_at)}</td></tr>)}</tbody>
            </table>
          </div> : <EmptyState title="Nenhuma alteração registrada" text="Quando você atualizar um preço, a mudança aparece neste histórico."/>}
        </TabsContent>
      </Tabs>
    </>}
    {editing && <SubscriptionEditor item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}/>}
    {paying && <Payment item={paying} onClose={() => setPaying(null)}/>}
  </div>
}function SubscriptionEditor({item,onClose}:{item?:Subscription;onClose:()=>void}) {
  const [form,setForm]=useState({name:item?.name||'',category:item?.category||'',amount:String(item?.amount??''),frequency:item?.frequency||'monthly',due_on:item?.due_on.slice(0,10)||today(),payment_method:item?.payment_method||'',scope:item?.scope||'personal',reminder_days:'3',notes:item?.notes||''});const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{if(item)await api.patch('/api/v1/personal/subscriptions/'+item.id,{amount:Number(form.amount),due_on:form.due_on});else await api.post('/api/v1/personal/subscriptions',{...form,amount:Number(form.amount),reminder_days:Number(form.reminder_days)});onClose()}catch(error){setError(error instanceof Error?error.message.replace(/^Conta não encontrada/, 'Assinatura não encontrada'):'Não foi possível salvar.')}finally{setBusy(false)}}
  return <Modal title={item?'Atualizar assinatura':'Nova assinatura'} description="O pagamento só será registrado quando você confirmar que realizou a cobrança." onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}>{!item&&<><label>Serviço<input required maxLength={240} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Categoria<input maxLength={160} value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/></label></>}<label>Valor (R$)<input type="number" inputMode="decimal" step="0.01" min="0" max="999999999.99" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label><label>Próximo vencimento<input type="date" required value={form.due_on} onChange={e=>setForm({...form,due_on:e.target.value})}/></label>{!item&&<><label>Frequência<select value={form.frequency} onChange={e=>setForm({...form,frequency:e.target.value === 'yearly' ? 'yearly' : 'monthly'})}><option value="monthly">Mensal</option><option value="yearly">Anual</option></select></label><label>Uso<select value={form.scope} onChange={e=>setForm({...form,scope:e.target.value === 'professional' ? 'professional' : 'personal'})}><option value="personal">Pessoal</option><option value="professional">Profissional</option></select></label><label>Forma de pagamento<input maxLength={160} value={form.payment_method} onChange={e=>setForm({...form,payment_method:e.target.value})}/></label><label>Avisar quantos dias antes<input type="number" min="0" max="30" required value={form.reminder_days} onChange={e=>setForm({...form,reminder_days:e.target.value})}/></label><label>Observações<textarea rows={3} maxLength={5000} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label></>}{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>Salvar assinatura</button></footer></form></Modal>
}
function Payment({item,onClose}:{item:Subscription;onClose:()=>void}) {
  const [day,setDay]=useState(today());const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{await api.post('/api/v1/personal/subscriptions/'+item.id+'/payments',{due_on:item.due_on.slice(0,10),paid_on:day});onClose()}catch(error){setError(error instanceof Error?error.message.replace(/^Conta não encontrada/, 'Assinatura não encontrada'):'Não foi possível confirmar.')}finally{setBusy(false)}}
  return <Modal title={'Confirmar pagamento de '+item.name} description="Confirme somente se este valor já foi pago. O próximo vencimento avança após a confirmação." onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}><p>{money(Number(item.amount))} · vencimento {civilDate(item.due_on)}</p><label>Data do pagamento<input type="date" required max={today()} value={day} onChange={e=>setDay(e.target.value)}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>Confirmar que paguei</button></footer></form></Modal>
}

