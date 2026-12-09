import { useId, useState } from 'react'
import { CalendarDays, ChartNoAxesCombined, CreditCard, Plus, Target, TrendingUp } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { money, civilDate, today } from '@/types/crm'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Cycle, Entry, Finance, Plan } from './personalData'
import { FinanceEmpty, FinanceMetric } from './PersonalFinanceUI'
import './PersonalFinance.css'

const amount = (value: number | null | undefined) => value == null ? '—' : money(Number(value))
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const formatMonth = (month: string) => monthLabel.format(new Date(month.slice(0, 7) + '-01T12:00:00Z'))

export default function PersonalFinance() {
  const [params, setParams] = useSearchParams()
  const [cycle, setCycle] = useState('')
  const remote = useRemote<Finance>('/api/v1/personal/finance' + (cycle ? '?cycle=' + encodeURIComponent(cycle) : ''))
  const [creating, setCreating] = useState(false)
  const data = remote.data
  const selected = data?.cycles.find(item => item.id === data.selected_cycle)
  const month = today().slice(0, 7) + '-01'
  const plan = data?.plans.find(item => item.month.slice(0, 10) === month)

  function changeSection(section: string) {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      if (section === 'goals') next.set('section', 'goals')
      else next.delete('section')
      return next
    }, { replace: true })
  }

  return <div className="module-page personal-ledger">
    <Tabs value={params.get('section') === 'goals' ? 'goals' : 'invoices'} onValueChange={changeSection}>
      <header className="page-heading personal-ledger-heading">
        <h1>Faturas</h1>
        <TabsList className="personal-ledger-tabs" aria-label="Faturas e metas">
          <TabsTrigger value="invoices"><CreditCard size={16} aria-hidden="true"/> Faturas</TabsTrigger>
          <TabsTrigger value="goals"><Target size={16} aria-hidden="true"/> Metas</TabsTrigger>
        </TabsList>
      </header>
      {remote.loading && !data ? <LoadingState/> : remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : data && <>
        <TabsContent value="invoices" className="personal-ledger-stack">
          {selected ? <InvoiceWorkspace
            data={data}
            selected={selected}
            onCycleChange={setCycle}
            onCreate={() => setCreating(true)}
          /> : <div className="personal-ledger-panel">
            <FinanceEmpty icon={CreditCard} title="Comece por um ciclo"
              action={<button type="button" className="button button-primary" onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden="true"/> Novo ciclo
              </button>}>
              Informe o cartão e as datas do ciclo para acompanhar o valor da fatura.
            </FinanceEmpty>
          </div>}
        </TabsContent>
        <TabsContent value="goals" className="personal-ledger-stack">
          <div className={plan ? 'personal-ledger-grid' : undefined}>
            {plan && <section className="personal-ledger-panel" aria-labelledby="monthly-goal-progress">
              <header>
                <h2 id="monthly-goal-progress">Economia de {formatMonth(month)}</h2>
              </header>
              <GoalProgress plan={plan} projected={data.summary.projected} current={data.summary.current}/>
            </section>}
            <section className="personal-ledger-panel" aria-labelledby="monthly-goal-edit">
              <header>
                <h2 id="monthly-goal-edit">{plan ? 'Editar planejamento' : 'Planejar o mês'}</h2>
                <p>{formatMonth(month)}</p>
              </header>
              <MonthlyPlan key={month} plan={plan} month={month}/>
            </section>
          </div>
          {data.plans.length > 0 && <section className="personal-ledger-panel" aria-labelledby="goal-history">
            <header><h2 id="goal-history">Planejamento por mês</h2></header>
            <div className="personal-ledger-table" tabIndex={0} role="region" aria-label="Histórico de planejamento">
              <table><thead><tr><th scope="col">Mês</th><th scope="col">Orçamento</th><th scope="col">Meta</th><th scope="col">Guardado</th></tr></thead>
                <tbody>{data.plans.map(item => <tr key={item.month}><th scope="row">{formatMonth(item.month)}</th><td>{amount(item.budget)}</td><td>{amount(item.savings_goal)}</td><td>{amount(item.saved)}</td></tr>)}</tbody>
              </table>
            </div>
          </section>}
        </TabsContent>
      </>}
    </Tabs>
    {creating && <NewCycle onClose={() => setCreating(false)} onSaved={id => { setCycle(id); setCreating(false) }}/>}
  </div>
}

function InvoiceWorkspace({ data, selected, onCycleChange, onCreate }: {
  data: Finance
  selected: Cycle
  onCycleChange: (id: string) => void
  onCreate: () => void
}) {
  const { summary, monthly } = data
  const hasHistory = summary.history.length > 0
  const hasTrend = summary.history.length > 1
  const hasComparison = monthly.length > 0

  return <>
    <div className="personal-ledger-toolbar">
      <label>Ciclo da fatura
        <select value={selected.id} onChange={event => onCycleChange(event.target.value)}>
          {data.cycles.map(item => <option key={item.id} value={item.id}>{item.name} · fecha {civilDate(item.closes_on)}</option>)}
        </select>
      </label>
      <button className="button button-secondary" type="button" onClick={onCreate}>
        <Plus size={16} aria-hidden="true"/> Novo ciclo
      </button>
    </div>
    {hasHistory && <dl className="personal-ledger-metrics" aria-label="Indicadores do ciclo selecionado">
      {summary.current != null && <FinanceMetric icon={CreditCard} label="Fatura atual" value={summary.current} primary/>}
      {summary.variation != null && <FinanceMetric icon={TrendingUp} label="Variação entre registros" value={summary.variation}/>}
      {summary.average != null && <FinanceMetric icon={CalendarDays} label="Variação média por dia" value={summary.average}/>}
      {summary.projected != null && <FinanceMetric icon={ChartNoAxesCombined} label="Projeção no fechamento" value={summary.projected}/>}
    </dl>}
    <div className={hasTrend ? 'personal-ledger-grid' : undefined}>
      {hasTrend && <section className="personal-ledger-panel" aria-labelledby="invoice-history">
        <header>
          <h2 id="invoice-history">Evolução deste ciclo</h2>
          <p>{civilDate(summary.history[0].recorded_on)} a {civilDate(summary.history.at(-1)?.recorded_on)}</p>
        </header>
        <InvoiceTrend rows={summary.history}/>
        {summary.projected != null && <p>A projeção usa a variação média líquida por dia decorrido.</p>}
      </section>}
      <section className="personal-ledger-panel personal-ledger-entry" aria-labelledby="invoice-entry">
        <header>
          <h2 id="invoice-entry">{hasHistory ? 'Registrar valor da fatura' : 'Primeiro registro do ciclo'}</h2>
          <p>{civilDate(selected.starts_on)} a {civilDate(selected.closes_on)}</p>
        </header>
        <InvoiceEntry key={selected.id} cycle={selected}/>
      </section>
    </div>
    {(hasHistory || hasComparison) && <div className={hasHistory && hasComparison ? 'personal-ledger-grid' : undefined}>
      {hasHistory && <section className="personal-ledger-panel" aria-labelledby="invoice-records">
        <header>
          <h2 id="invoice-records">Histórico de registros</h2>
          <p>{summary.history.length} {summary.history.length === 1 ? 'registro' : 'registros'}</p>
        </header>
        <div className="personal-ledger-table" tabIndex={0} role="region" aria-label="Histórico da fatura">
          <table><thead><tr><th scope="col">Data</th><th scope="col">Fatura</th><th scope="col">Variação</th></tr></thead>
            <tbody>{[...summary.history].reverse().map(row => <tr key={row.recorded_on}>
              <th scope="row"><time dateTime={row.recorded_on}>{civilDate(row.recorded_on)}</time></th>
              <td>{amount(row.amount)}</td><td>{amount(row.variation)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>}
      {hasComparison && <CycleComparison monthly={monthly}/>}
    </div>}
  </>
}

function GoalProgress({ plan, projected, current }: { plan: Plan; projected: number | null; current: number | null }) {
  const target = Number(plan.savings_goal)
  const saved = Number(plan.saved)
  const percent = target > 0 ? Math.round(saved / target * 100) : null
  return <>
    {percent != null && <div className="personal-ledger-goal">
      <strong>{new Intl.NumberFormat('pt-BR').format(percent)}%</strong>
      <span>{amount(saved)} de {amount(target)}</span>
      <progress aria-label="Progresso da meta mensal" value={Math.min(100, percent)} max={100}/>
    </div>}
    <dl className="personal-ledger-facts">
      <dt>Meta de economia</dt><dd>{amount(target)}</dd>
      <dt>Efetivamente guardado</dt><dd>{amount(saved)}</dd>
      <dt>Falta guardar</dt><dd>{amount(Math.max(0, target - saved))}</dd>
      <dt>Disponibilidade após a meta</dt><dd>{projected == null ? 'Aguardando registros da fatura' : amount(Number(plan.income) - projected - target)}</dd>
    </dl>
    {projected != null && <p>Disponibilidade estimada pela renda, projeção da fatura selecionada e meta de economia.</p>}
    {current != null && current > Number(plan.budget) && <p role="status" className="form-error">A fatura selecionada está acima do orçamento mensal informado.</p>}
  </>
}

function CycleComparison({ monthly }: { monthly: Finance['monthly'] }) {
  const max = Math.max(1, ...monthly.map(item => Number(item.total)))
  return <section className="personal-ledger-panel" aria-labelledby="cycle-comparison">
    <header>
      <h2 id="cycle-comparison">Faturas por mês de fechamento</h2>
      <p>Última leitura de cada ciclo, somada pelo mês de fechamento.</p>
    </header>
    <ul className="personal-ledger-comparison">
      {monthly.map(item => <li key={item.month}>
        <div><time dateTime={item.month}>{formatMonth(item.month)}</time><strong>{amount(item.total)}</strong></div>
        <div><span className="personal-ledger-bar" aria-hidden="true"><i style={{ width: (Number(item.total) / max * 100) + '%' }}/></span>
          <small>{item.cycles} {item.cycles === 1 ? 'ciclo' : 'ciclos'}</small></div>
      </li>)}
    </ul>
  </section>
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
  return <form className="crm-form personal-ledger-plan-form" onSubmit={save}>{(Object.keys(labels) as (keyof typeof labels)[]).map(key=><label key={key}>{labels[key]}<input required type="number" inputMode="decimal" min="0" max="999999999.99" step="0.01" value={form[key]} onChange={e=>{setSuccess(false);setForm({...form,[key]:e.target.value})}}/></label>)}{error&&<p className="form-error" role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar metas'}</button>{success&&<p className="form-success" role="status">Metas salvas.</p>}</form>
}

function InvoiceTrend({ rows }: { rows: Entry[] }) {
  const gradientId = useId()
  const values = rows.map(row => Number(row.amount))
  const peak = Math.max(...values)
  const half = peak ? Math.pow(10, Math.floor(Math.log10(peak))) : 1
  const ceiling = Math.max(2 * half, Math.ceil(peak / (2 * half)) * 2 * half)
  const time = (day: string) => Date.parse(day.slice(0, 10) + 'T00:00:00Z')
  const start = time(rows[0].recorded_on)
  const span = time(rows[rows.length - 1].recorded_on) - start || 1
  const points = rows.map(row => [
    5 + (time(row.recorded_on) - start) / span * 590,
    145 - Number(row.amount) / ceiling * 140,
  ])
  const line = points.map(point => point.join(',')).join(' ')

  return <figure className="personal-ledger-chart" role="img" aria-label="Evolução do valor da fatura. Valores e datas completos no histórico de registros.">
    <div className="personal-ledger-axis" aria-hidden="true"><span>{amount(ceiling)}</span><span>{amount(ceiling / 2)}</span><span>{amount(0)}</span></div>
    <svg viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={gradientId} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".25"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
      {[5, 75, 145].map(height => <line key={height} x1="0" x2="600" y1={height} y2={height} className="personal-ledger-chart-grid"/>)}
      <polygon points={line + ' 595,145 5,145'} fill={'url(#' + gradientId + ')'}/>
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
      {points.map(([x, y], index) => <circle key={rows[index].recorded_on} cx={x} cy={y} r="3.5" fill="currentColor"/>)}
    </svg>
  </figure>
}
