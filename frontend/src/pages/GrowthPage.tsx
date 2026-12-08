import { useState } from 'react'
import { CalendarDays, Radar } from 'lucide-react'
import { useRemote } from '@/hooks/useRemote'
import { ErrorState, LoadingState } from '@/components/ui/DataState'
import { money, today } from '@/types/crm'
import GrowthLibrary from './GrowthLibrary'
import GrowthOpportunity from './GrowthOpportunity'
import GrowthPlan from './GrowthPlan'
import { growthPath, type Detail, type GrowthTool, type Library } from './growthTypes'
import './GrowthPage.css'

type Props = {
  record?:string;initialLead?:string;initialProfile?:string;initialTool?:GrowthTool;
  onOpportunity:(id?:string,tool?:GrowthTool)=>void;onPipeline:(id?:string)=>void;onAgenda:(id?:string)=>void;onClient:(id:string)=>void
  onSearch:(profile?:string)=>void;onProposal?:(id:string)=>void;onQuote?:(id:string)=>void;canPropose:boolean
}
const growthTabs = ['Plano de ação', 'Biblioteca', 'Indicadores'] as const
type MetricsRow = { opportunity_id:string;kinds:string[];niche:string|null;service:string|null;strategy:string|null }
type Metrics = { rows:MetricsRow[];pending:number;summary?: {
  added: number; contacted: number; active: number; pending: number; sentProposals: number; acceptedProposals: number;
  conversionRate: number | null; opportunityValue: number; wonValue: number;
} }
const asPercent=(numerator:number,denominator:number)=>denominator?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(numerator/denominator):'—'

function GrowthMetrics(){
  const current=today()
  const [from,setFrom]=useState(current.slice(0,7)+'-01')
  const [to,setTo]=useState(current)
  const [dimension,setDimension]=useState<'niche'|'service'|'strategy'>('service')
  const validPeriod = Boolean(from && to && from <= to && Date.parse(to) - Date.parse(from) <= 366 * 86_400_000)
  const remote=useRemote<Metrics>(validPeriod?growthPath+'/metrics?'+new URLSearchParams({from,to}):null)
  const summary = remote.data?.summary
  const rows=remote.data?.rows??[]
  const count=(kind:string)=>rows.filter(row=>row.kinds.includes(kind)).length
  const countPair=(base:string,event:string)=>rows.filter(row=>row.kinds.includes(base)&&row.kinds.includes(event)).length
  const activity = [
    { label:'Abordadas', value:summary?.contacted ?? count('sent') },
    { label:'Respostas', value:count('reply') },
    { label:'Reuniões', value:count('meeting') },
    { label:'Propostas enviadas', value:summary?.sentProposals ?? count('proposal') },
    { label:'Contratações', value:count('won') },
    { label:'Oportunidades perdidas', value:count('lost') },
  ]
  const peak = Math.max(...activity.map(item=>item.value),1)
  const groups=new Map<string,MetricsRow[]>()
  for(const row of rows){
    const key=row[dimension]||'Sem classificação'
    const group=groups.get(key)
    if(group)group.push(row)
    else groups.set(key,[row])
  }
  return <section className="growth-stack" aria-label="Indicadores comerciais">
    <div className="crm-panel crm-form growth-editor">
      <h2>Indicadores do período</h2>
      <div className="crm-form-grid"><label>Início<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Fim<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label></div>
      <p>As datas seguem o horário de Brasília. Oportunidades abertas, valor em aberto e follow-ups pendentes mostram a situação atual.</p>
      {!validPeriod && <p role="status">Informe início e fim em um intervalo de até um ano.</p>}
    </div>
    {remote.error?<ErrorState message={remote.error} retry={remote.reload}/>:remote.loading&&!remote.data?<LoadingState/>:remote.data&&<>
      <dl className="crm-panel growth-metrics">{[
        ['Novas oportunidades',summary?.added ?? count('added')],
        ['Negociações em andamento',summary?.active ?? '—'],['Follow-ups pendentes',summary?.pending ?? remote.data.pending],
        ['Propostas aceitas',summary?.acceptedProposals ?? '—'],
        ['Valor em aberto',summary ? money(summary.opportunityValue) : '—'],['Valor dos ganhos',summary ? money(summary.wonValue) : '—'],
        ['Taxa de conversão',summary?.conversionRate == null ? '—' : asPercent(summary.conversionRate,100)],
        ['Taxa de resposta',asPercent(countPair('sent','reply'),count('sent'))],
      ].map(([label,value])=>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="growth-report-grid">
        <section className="crm-panel growth-editor">
          <h2>Atividade comercial</h2>
          <p>Oportunidades com cada tipo de atividade no período.</p>
          <ul className="growth-activity">{activity.map((item,index)=><li key={item.label}>
            <span>{item.label}</span><i aria-hidden="true" data-series={index < 3 ? 'contact' : 'result'}><b style={{ width: item.value / peak * 100 + '%' }}/></i>
            <strong>{item.value}</strong>
          </li>)}</ul>
        </section>
        <section className="crm-panel crm-form growth-editor"><h2>Conversão por grupo</h2>
        <p>A taxa geral de conversão considera negócios ganhos sobre ganhos e perdidos no período. A taxa de resposta considera abordagens e respostas registradas no mesmo período. Em cada grupo, a conversão acompanha as oportunidades criadas e ganhas no intervalo.</p>
        <label>Agrupar por<select value={dimension} onChange={e=>setDimension(e.target.value as typeof dimension)}><option value="service">Serviço</option><option value="niche">Nicho</option><option value="strategy">Estratégia</option></select></label>
        {[...groups].map(([name,group])=>{
          const base=group.filter(row=>row.kinds.includes('added'))
          const won=base.filter(row=>row.kinds.includes('won')).length
          return <div className="growth-row" key={name}><strong>{name}</strong><span>{won} de {base.length} · {asPercent(won,base.length)}</span></div>
        })}
        {!groups.size&&<p>Sem oportunidades com atividade no período.</p>}
        </section>
      </div>
    </>}
  </section>
}

export default function GrowthPage(props:Props){
  const {record,onOpportunity,onPipeline,onAgenda,onClient,onSearch,onProposal,onQuote}=props
  const [tab,setTab]=useState<(typeof growthTabs)[number]>('Plano de ação')
  const library=useRemote<Library>(record||tab==='Biblioteca'?growthPath+'/templates':null)
  const detail=useRemote<Detail>(record?growthPath+'/opportunities/'+encodeURIComponent(record):null)
  return <div className="module-page growth-page">
    <header className="page-heading growth-heading"><div><h1>Abelha Growth</h1><p className="page-subtitle">Planeje os próximos contatos e acompanhe cada oportunidade.</p></div>
      <div className="growth-actions"><button className="button button-secondary" onClick={()=>onAgenda()}><CalendarDays aria-hidden="true" size={17}/> Agenda</button>
        <button className="button button-primary" onClick={()=>onSearch()}><Radar aria-hidden="true" size={17}/> Buscar leads</button></div>
    </header>
    <div className="growth-view-tabs" aria-label="Visões do Growth" role="group">
      {growthTabs.map(value=><button key={value} type="button" aria-pressed={!record&&tab===value} onClick={()=>{setTab(value);if(record)onOpportunity()}}>{value}</button>)}
    </div>
    {record ? detail.error||library.error ? <ErrorState message={detail.error||library.error||''} retry={()=>{detail.reload();library.reload()}}/>:
      detail.data&&library.data?<GrowthOpportunity key={`${record}:${props.initialTool ?? ''}`} detail={detail.data} library={library.data} initialLead={props.initialLead} initialProfile={props.initialProfile} initialTool={props.initialTool}
        onPipeline={()=>onPipeline(record)} onClient={()=>onClient(detail.data!.client_id)} onAgenda={onAgenda}
        onQuote={onQuote?()=>onQuote(record):undefined} canPropose={props.canPropose} onProposal={onProposal}/>:<LoadingState/>
      :tab==='Biblioteca'?library.error?<ErrorState message={library.error} retry={library.reload}/>:library.data?<GrowthLibrary library={library.data} onRefresh={library.reload} onSearch={onSearch}/>:<LoadingState/>
      :tab==='Indicadores'?<GrowthMetrics/>
      :<GrowthPlan onOpportunity={onOpportunity} onPipeline={()=>onPipeline()}/>}
  </div>
}
