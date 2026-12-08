import { useState } from 'react'
import { CalendarDays, CircleDollarSign, CreditCard, Plus, Target, TrendingUp } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { money, civilDate, today } from '@/types/crm'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Cycle, Entry, Finance, Plan } from './personalData'
import '../DashboardPage.css'
import '../WorkspaceSettingsPage.css'
import './PersonalWorkspace.css'

const amount = (value: number | null | undefined) => value == null ? '—' : money(Number(value))
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatMonth = (month: string) => monthLabel.format(new Date(month.slice(0, 7) + '-01T12:00:00Z'))

export default function PersonalFinance() {
  const [params] = useSearchParams()
  const [cycle, setCycle] = useState('')
  const remote = useRemote<Finance>('/api/v1/personal/finance' + (cycle ? '?cycle=' + encodeURIComponent(cycle) : ''))
  const [creating, setCreating] = useState(false)
  const data = remote.data
  const selected = data?.cycles.find(item => item.id === data.selected_cycle)
  const month = today().slice(0, 7) + '-01'
  const plan = data?.plans.find(item => item.month.slice(0, 10) === month)
  const chartMax = Math.max(1, ...(data?.monthly.map(item => Number(item.total)) ?? []))

  return <div className="module-page overview-v202 personal-v203 personal-finance">
    <header className="page-heading"><h1>Faturas</h1></header>
    {remote.loading && !data ? <LoadingState/> : remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : data && <Tabs defaultValue={params.get('section') === 'goals' ? 'goals' : 'invoices'} className="personal-finance-tabs">
      <TabsList className="settings-v202-tabs personal-module-tabs" aria-label="Faturas e metas">
        <TabsTrigger value="invoices"><CreditCard size={16} aria-hidden="true"/> Faturas</TabsTrigger>
        <TabsTrigger value="goals"><Target size={16} aria-hidden="true"/> Metas</TabsTrigger>
      </TabsList>
      <TabsContent value="invoices" className="personal-finance-content">
        <div className="crm-toolbar personal-finance-toolbar">
          {selected && <label>Ciclo da fatura
            <select value={selected.id} onChange={event => setCycle(event.target.value)}>
              {data.cycles.map(item => <option key={item.id} value={item.id}>{item.name} · fecha {civilDate(item.closes_on)}</option>)}
            </select>
          </label>}
          <button className="button button-secondary" type="button" onClick={() => setCreating(true)}><Plus size={17} aria-hidden="true"/> Novo ciclo</button>
        </div>
        {selected ? <>
          <section className="overview-metrics personal-summary" aria-label="Indicadores do ciclo selecionado">
            <FinanceMetric icon={CreditCard} label="Fatura atual" value={data.summary.current}/>
            <FinanceMetric icon={TrendingUp} label="Variação entre registros" value={data.summary.variation}/>
            <FinanceMetric icon={CalendarDays} label="Variação média por dia" value={data.summary.average}/>
            <FinanceMetric icon={CircleDollarSign} label="Projeção no fechamento" value={data.summary.projected}/>
          </section>
          <div className="personal-grid personal-finance-grid">
            <section className="crm-panel personal-section" aria-labelledby="invoice-entry">
              <h2 id="invoice-entry">Como está a fatura hoje?</h2>
              <p className="page-subtitle">Ciclo de {civilDate(selected.starts_on)} a {civilDate(selected.closes_on)}.</p>
              <InvoiceEntry key={selected.id} cycle={selected}/>
            </section>
            <section className="crm-panel personal-section" aria-labelledby="invoice-history">
              <h2 id="invoice-history">Evolução deste ciclo</h2>
              {data.summary.history.length ? <>
                <InvoiceTrend rows={data.summary.history}/>
                <div className="personal-table-wrap" tabIndex={0} role="region" aria-label="Histórico da fatura">
                  <table className="personal-table"><thead><tr><th scope="col">Registro</th><th scope="col">Fatura</th><th scope="col">Variação</th></tr></thead>
                    <tbody>{data.summary.history.map(row => <tr key={row.recorded_on}><td>{civilDate(row.recorded_on)}</td><td>{amount(row.amount)}</td><td>{amount(row.variation)}</td></tr>)}</tbody>
                  </table>
                </div>
                <p className="page-subtitle">A variação é a diferença entre leituras. A projeção usa a variação média líquida por dia decorrido.</p>
              </> : <EmptyState title="Seu primeiro registro" text="Registre o valor atual da fatura para começar o histórico."/>}
            </section>
          </div>
        </> : <section className="crm-panel">
          <EmptyState title="Comece por uma fatura" text="Cadastre o cartão e o período de fechamento para registrar os valores do ciclo.">
            <button className="button button-primary" onClick={() => setCreating(true)}>Cadastrar ciclo</button>
          </EmptyState>
        </section>}
        <section className="crm-panel personal-section" aria-labelledby="cycle-comparison">
          <h2 id="cycle-comparison">Faturas por mês de fechamento</h2>
          <p className="page-subtitle">Soma da última leitura de cada ciclo com fechamento no mês.</p>
          {data.monthly.length ? <div className="personal-monthly-chart" tabIndex={0} role="region" aria-label="Comparação entre meses">
            {[...data.monthly].reverse().map(item => <div key={item.month}>
              <strong>{amount(item.total)}</strong>
              <i style={{ height: Math.max(0, Number(item.total) / chartMax * 132) }} aria-hidden="true"/>
              <time dateTime={item.month}>{formatMonth(item.month)}</time>
              <small>{item.cycles} {item.cycles === 1 ? 'ciclo' : 'ciclos'}</small>
            </div>)}
          </div> : <p className="page-subtitle">Nenhuma fatura com leitura registrada para comparar.</p>}
        </section>
      </TabsContent>

      <TabsContent value="goals" className="personal-finance-content">
        <div className="personal-grid">
          <section className="crm-panel personal-section" aria-labelledby="monthly-goal-progress">
            <h2 id="monthly-goal-progress">Economia de {formatMonth(month)}</h2>
            {plan ? <GoalProgress plan={plan} projected={data.summary.projected} current={data.summary.current}/> :
              <EmptyState title="Nenhuma meta neste mês" text="Informe a meta de economia e quanto você já guardou para acompanhar o progresso."/>}
          </section>
          <section className="crm-panel personal-section" aria-labelledby="monthly-goal-edit">
            <h2 id="monthly-goal-edit">{plan ? 'Editar planejamento do mês' : 'Planejar o mês'}</h2>
            <p className="page-subtitle">Informe quanto quer guardar e o valor que já separou.</p>
            <MonthlyPlan key={month} plan={plan} month={month}/>
          </section>
        </div>
        <section className="crm-panel personal-section" aria-labelledby="goal-history">
          <h2 id="goal-history">Planejamento por mês</h2>
          {data.plans.length ? <div className="personal-table-wrap" tabIndex={0} role="region" aria-label="Planejamento dos meses anteriores">
            <table className="personal-table"><thead><tr><th scope="col">Mês</th><th scope="col">Orçamento</th><th scope="col">Meta</th><th scope="col">Guardado</th></tr></thead>
              <tbody>{data.plans.map(item => <tr key={item.month}><td>{formatMonth(item.month)}</td><td>{amount(item.budget)}</td><td>{amount(item.savings_goal)}</td><td>{amount(item.saved)}</td></tr>)}</tbody>
            </table>
          </div> : <p className="page-subtitle">Sem metas registradas.</p>}
        </section>
      </TabsContent>
    </Tabs>}
    {creating && <NewCycle onClose={() => setCreating(false)} onSaved={id => { setCycle(id); setCreating(false) }}/>}
  </div>
}

function FinanceMetric({ icon: Icon, label, value }: { icon: typeof CreditCard; label: string; value: number | null }) {
  return <article className="overview-metric">
    <span className="overview-metric-icon"><Icon size={17} aria-hidden="true"/></span>
    <div><span>{label}</span><strong>{amount(value)}</strong></div>
  </article>
}

function GoalProgress({ plan, projected, current }: { plan: Plan; projected: number | null; current: number | null }) {
  const target = Number(plan.savings_goal)
  const saved = Number(plan.saved)
  const percent = target > 0 ? Math.round(saved / target * 100) : null
  return <>
    {percent != null && <div className="personal-progress personal-goal-progress">
      <progress aria-label="Progresso da meta mensal" value={Math.min(100, percent)} max={100}/>
      <strong>{new Intl.NumberFormat('pt-BR').format(percent)}%</strong>
    </div>}
    <dl className="personal-facts personal-goal-facts">
      <dt>Meta de economia</dt><dd>{amount(target)}</dd>
      <dt>Efetivamente guardado</dt><dd>{amount(saved)}</dd>
      <dt>Falta guardar</dt><dd>{amount(Math.max(0, target - saved))}</dd>
      <dt>Disponibilidade após a meta</dt><dd>{projected == null ? 'Aguardando registros da fatura' : amount(Number(plan.income) - projected - target)}</dd>
    </dl>
    {projected != null && <p className="page-subtitle">Disponibilidade estimada pela renda, projeção da fatura selecionada e meta de economia.</p>}
    {current != null && current > Number(plan.budget) && <p role="status" className="form-error">A fatura selecionada está acima do orçamento mensal informado.</p>}
  </>
}
function InvoiceEntry({cycle}:{cycle:Cycle}) {
  const currentDay = today()
  const starts = cycle.starts_on.slice(0, 10)
  const ends = cycle.closes_on.slice(0, 10)
  const lastAvailable = ends < currentDay ? ends : currentDay
  const [day,setDay]=useState(lastAvailable);const [value,setValue]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [success,setSuccess]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');setSuccess('');try{await api.post('/api/v1/personal/finance/entries',{cycle_id:cycle.id,recorded_on:day,amount:Number(value)});setSuccess('Fatura registrada. Se já havia um valor nesta data, ele foi atualizado.')}catch(error){setError(error instanceof Error?error.message:'Não foi possível registrar.')}finally{setBusy(false)}}
  if (currentDay < starts) return <p className="page-subtitle">Os registros deste ciclo começam em {civilDate(starts)}.</p>
  return <form className="crm-form" onSubmit={save}><label>Data do registro<input type="date" required value={day} min={starts} max={lastAvailable} onChange={e=>setDay(e.target.value)}/></label><label>Valor atual da fatura (R$)<input required inputMode="decimal" type="number" min="0" max="999999999.99" step="0.01" value={value} onChange={e=>setValue(e.target.value)}/></label><button className="button button-primary" disabled={busy}>{busy?'Registrando…':'Registrar fatura'}</button>{error&&<p className="form-error" role="alert">{error}</p>}{success&&<p className="form-success" role="status">{success}</p>}</form>
}
function NewCycle({onClose,onSaved}:{onClose:()=>void;onSaved:(id:string)=>void}) {
  const [form,setForm]=useState({name:'',starts_on:today().slice(0,7)+'-01',closes_on:today()});const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{const row=await api.post<Cycle>('/api/v1/personal/finance/cycles',form);onSaved(row.id)}catch(error){setError(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
  return <Modal title="Novo ciclo de fatura" description="Separe os períodos para que o fechamento ou pagamento não misture duas faturas." onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}><label>Cartão / identificação<input required maxLength={160} placeholder="Cartão pessoal · novembro" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Início do ciclo<input required type="date" value={form.starts_on} onChange={e=>setForm({...form,starts_on:e.target.value})}/></label><label>Fechamento<input required type="date" min={form.starts_on} value={form.closes_on} onChange={e=>setForm({...form,closes_on:e.target.value})}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Cancelar</button><button className="button button-primary" disabled={busy}>Criar ciclo</button></footer></form></Modal>
}
function MonthlyPlan({plan,month}:{plan?:Plan;month:string}) {
  const [form,setForm]=useState({income:plan?.income??'',budget:plan?.budget??'',savings_goal:plan?.savings_goal??'',saved:plan?.saved??''});const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [success,setSuccess]=useState(false)
  const labels={income:'Renda mensal (R$)',budget:'Orçamento da fatura (R$)',savings_goal:'Quero guardar (R$)',saved:'Já guardei de fato (R$)'}
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');setSuccess(false);try{await api.post('/api/v1/personal/finance/plans',{month,...Object.fromEntries(Object.entries(form).map(([k,v])=>[k,Number(v)]))});setSuccess(true)}catch(error){setError(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
  return <form className="crm-form" onSubmit={save}>{(Object.keys(labels) as (keyof typeof labels)[]).map(key=><label key={key}>{labels[key]}<input required type="number" inputMode="decimal" min="0" max="999999999.99" step="0.01" value={form[key]} onChange={e=>{setSuccess(false);setForm({...form,[key]:e.target.value})}}/></label>)}{error&&<p className="form-error" role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar metas'}</button>{success&&<p className="form-success" role="status">Metas salvas.</p>}</form>
}
function InvoiceTrend({rows}:{rows:Entry[]}) {
  const values=rows.map(row=>Number(row.amount));const min=Math.min(...values),range=Math.max(...values)-min||1
  const points=rows.map((row,index)=>`${20+index/Math.max(1,rows.length-1)*560},${150-(Number(row.amount)-min)/range*125}`).join(' ')
  return <figure className="invoice-chart"><svg viewBox="0 0 600 180" role="img" aria-label="Evolução do valor da fatura entre registros. Os valores completos estão na tabela."><line x1="20" y1="155" x2="580" y2="155" stroke="currentColor" opacity="0.2"/><polyline points={points} fill="none" stroke="currentColor" strokeWidth="3"/>{rows.map((row,index)=><circle key={row.recorded_on} cx={20+index/Math.max(1,rows.length-1)*560} cy={150-(Number(row.amount)-min)/range*125} r="4" fill="currentColor"/>)}</svg><figcaption>{civilDate(rows[0].recorded_on)} a {civilDate(rows.at(-1)?.recorded_on)}</figcaption></figure>
}

