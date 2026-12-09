import { useState } from 'react'
import { CalendarDays, CreditCard, Plus, ReceiptText, Repeat2, Wallet } from 'lucide-react'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { money, civilDate, today } from '@/types/crm'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Subscription, Subscriptions } from './personalData'
import { FinanceEmpty, FinanceMetric } from './PersonalFinanceUI'
import './PersonalFinance.css'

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

  return <div className="module-page personal-ledger">
    <header className="page-heading personal-ledger-heading">
      <h1>Assinaturas</h1>
      <button type="button" className="button button-primary" onClick={() => setEditing('new')}><Plus size={16} aria-hidden="true"/> Nova assinatura</button>
    </header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {remote.loading && !data ? <LoadingState/> : remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : data && <>
      <div className="personal-ledger-stack">
        {active.length > 0 && <dl className="personal-ledger-metrics" aria-label="Valores recorrentes das assinaturas ativas">
          <FinanceMetric icon={Repeat2} label="Recorrências mensais" value={total('monthly')}/>
          <FinanceMetric icon={CalendarDays} label="Recorrências anuais" value={total('yearly')}/>
          <FinanceMetric icon={Wallet} label="Previsão anual total" value={data.annual} note={money(data.monthly) + ' por mês, em média'} primary/>
        </dl>}
        <Tabs defaultValue="list" className="personal-ledger-panel">
          <TabsList className="personal-ledger-tabs personal-ledger-tabs-start" aria-label="Assinaturas e histórico">
            <TabsTrigger value="list">Compromissos</TabsTrigger>
            <TabsTrigger value="payments">Pagamentos confirmados</TabsTrigger>
            <TabsTrigger value="changes">Alterações de preço</TabsTrigger>
          </TabsList>
          <TabsContent value="list" className="personal-ledger-stack">
            {data.subscriptions.length > 0 && <header className="personal-ledger-list-heading">
              <div><h2>Serviços recorrentes</h2><p className="personal-ledger-list-count">{active.length} {active.length === 1 ? 'assinatura ativa' : 'assinaturas ativas'}</p></div>
              <label>Uso <select value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">Pessoal e profissional</option><option value="personal">Pessoal</option><option value="professional">Profissional</option>
              </select></label>
            </header>}
            {subscribed?.length ? <ul className="personal-ledger-subscriptions">{subscribed.map(item => <li key={item.id}>
              <div className="personal-ledger-service">
                <span className="personal-ledger-icon"><Repeat2 size={18} aria-hidden="true"/></span>
                <div>
                  <h3>{item.name}</h3>
                  <p>{item.scope === 'personal' ? 'Pessoal' : 'Profissional'}{item.category && ' · ' + item.category}</p>
                  {item.notes && <p>{item.notes}</p>}
                  {item.payment_method && <p>Pagamento · {item.payment_method}</p>}
                </div>
              </div>
              <div className="personal-ledger-recurring"><strong>{money(Number(item.amount))}</strong><small>{item.frequency === 'monthly' ? 'Mensal' : 'Anual'}</small></div>
              <div className="personal-ledger-recurring">
                <time dateTime={item.due_on.slice(0, 10)}>{civilDate(item.due_on)}</time>
                <small>{item.active && item.due_on.slice(0, 10) < day ? 'Vencida' : 'Próximo vencimento'}</small>
              </div>
              <span className={item.active ? 'status-pill personal-ledger-active' : 'status-pill'}>{item.active ? 'Ativa' : 'Pausada'}</span>
              <div className="personal-ledger-subscription-actions">
                <button type="button" className="button button-secondary" disabled={!item.active} onClick={() => setPaying(item)}>Confirmar pagamento</button>
                <div>
                  <button type="button" className="text-button" onClick={() => setEditing(item)}>Atualizar valor</button>
                  <button type="button" className="text-button" disabled={!!busy} onClick={() => void toggle(item)}>{item.active ? 'Pausar' : 'Retomar'}</button>
                </div>
              </div>
            </li>)}</ul> : <FinanceEmpty icon={Repeat2} title={filter === 'all' ? 'Nenhuma assinatura cadastrada' : 'Nenhuma assinatura neste filtro'}>
              {filter === 'all' ? 'Adicione um serviço recorrente para acompanhar seu próximo vencimento.' : 'Altere o uso selecionado para consultar outras assinaturas.'}
            </FinanceEmpty>}
          </TabsContent>
          <TabsContent value="payments" className="personal-ledger-stack">
            {data.payments.length ? <div className="personal-ledger-table" tabIndex={0} role="region" aria-label="Histórico de pagamentos">
              <table><thead><tr><th scope="col">Assinatura</th><th scope="col">Vencimento</th><th scope="col">Pago em</th><th scope="col">Valor</th></tr></thead>
                <tbody>{data.payments.map(item => <tr key={item.id}><th scope="row">{names.get(item.subscription_id) ?? 'Assinatura'}</th><td>{civilDate(item.due_on)}</td><td>{civilDate(item.paid_on)}</td><td>{money(Number(item.amount))}</td></tr>)}</tbody>
              </table>
            </div> : <FinanceEmpty icon={ReceiptText} title="Nenhum pagamento confirmado">
              Confirme um pagamento em Compromissos para incluí-lo no histórico.
            </FinanceEmpty>}
          </TabsContent>
          <TabsContent value="changes" className="personal-ledger-stack">
            {data.changes.length ? <div className="personal-ledger-table" tabIndex={0} role="region" aria-label="Histórico de preços">
              <table><thead><tr><th scope="col">Assinatura</th><th scope="col">Valor anterior</th><th scope="col">Novo valor</th><th scope="col">Data</th></tr></thead>
                <tbody>{data.changes.map(item => <tr key={item.id}><th scope="row">{names.get(item.subscription_id) ?? 'Assinatura'}</th><td>{money(Number(item.previous_amount))}</td><td>{money(Number(item.new_amount))}</td><td>{civilDate(item.created_at)}</td></tr>)}</tbody>
              </table>
            </div> : <FinanceEmpty icon={CreditCard} title="Nenhuma alteração registrada">
              O histórico registra as mudanças de valor nas suas assinaturas.
            </FinanceEmpty>}
          </TabsContent>
        </Tabs>
      </div>
    </>}
    {editing && <SubscriptionEditor item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}/>}
    {paying && <Payment item={paying} onClose={() => setPaying(null)}/>}
  </div>
}

function SubscriptionEditor({item,onClose}:{item?:Subscription;onClose:()=>void}) {
  const [form,setForm]=useState({name:item?.name||'',category:item?.category||'',amount:String(item?.amount??''),frequency:item?.frequency||'monthly',due_on:item?.due_on.slice(0,10)||today(),payment_method:item?.payment_method||'',scope:item?.scope||'personal',reminder_days:'3',notes:item?.notes||''});const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{if(item)await api.patch('/api/v1/personal/subscriptions/'+item.id,{amount:Number(form.amount),due_on:form.due_on});else await api.post('/api/v1/personal/subscriptions',{...form,amount:Number(form.amount),reminder_days:Number(form.reminder_days)});onClose()}catch(error){setError(error instanceof Error?error.message.replace(/^Conta não encontrada/, 'Assinatura não encontrada'):'Não foi possível salvar.')}finally{setBusy(false)}}
  return <Modal title={item?'Atualizar assinatura':'Nova assinatura'} description="O pagamento só será registrado quando você confirmar que realizou a cobrança." onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}>{!item&&<><label>Serviço<input required maxLength={240} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Categoria<input maxLength={160} value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/></label></>}<label>Valor (R$)<input type="number" inputMode="decimal" step="0.01" min="0" max="999999999.99" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></label><label>Próximo vencimento<input type="date" required value={form.due_on} onChange={e=>setForm({...form,due_on:e.target.value})}/></label>{!item&&<><label>Frequência<select value={form.frequency} onChange={e=>setForm({...form,frequency:e.target.value === 'yearly' ? 'yearly' : 'monthly'})}><option value="monthly">Mensal</option><option value="yearly">Anual</option></select></label><label>Uso<select value={form.scope} onChange={e=>setForm({...form,scope:e.target.value === 'professional' ? 'professional' : 'personal'})}><option value="personal">Pessoal</option><option value="professional">Profissional</option></select></label><label>Forma de pagamento<input maxLength={160} value={form.payment_method} onChange={e=>setForm({...form,payment_method:e.target.value})}/></label><label>Avisar quantos dias antes<input type="number" min="0" max="30" required value={form.reminder_days} onChange={e=>setForm({...form,reminder_days:e.target.value})}/></label><label>Observações<textarea rows={3} maxLength={5000} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label></>}{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>Salvar assinatura</button></footer></form></Modal>
}
function Payment({item,onClose}:{item:Subscription;onClose:()=>void}) {
  const [day,setDay]=useState(today());const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{await api.post('/api/v1/personal/subscriptions/'+item.id+'/payments',{due_on:item.due_on.slice(0,10),paid_on:day});onClose()}catch(error){setError(error instanceof Error?error.message.replace(/^Conta não encontrada/, 'Assinatura não encontrada'):'Não foi possível confirmar.')}finally{setBusy(false)}}
  return <Modal title={'Confirmar pagamento de '+item.name} description="Confirme somente se este valor já foi pago. O próximo vencimento avança após a confirmação." onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}><p>{money(Number(item.amount))} · vencimento {civilDate(item.due_on)}</p><label>Data do pagamento<input type="date" required max={today()} value={day} onChange={e=>setDay(e.target.value)}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>Confirmar que paguei</button></footer></form></Modal>
}
