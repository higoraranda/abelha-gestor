import { useRef, useState, type ReactNode } from 'react'
import { CalendarDays, ChartNoAxesCombined, CircleDollarSign, ClipboardList, LibraryBig, Radar, TrendingUp, Waypoints } from 'lucide-react'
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
const growthTabs = [
  { label: 'Plano de ação', Icon: ClipboardList },
  { label: 'Biblioteca', Icon: LibraryBig },
  { label: 'Indicadores', Icon: ChartNoAxesCombined },
] as const
type MetricsRow = { opportunity_id:string;kinds:string[];niche:string|null;service:string|null;strategy:string|null }
type Metrics = { rows:MetricsRow[];pending:number;summary?: {
  added: number; contacted: number; active: number; pending: number; sentProposals: number; acceptedProposals: number;
  conversionRate: number | null; opportunityValue: number; wonValue: number;
} }
const asPercent=(numerator:number,denominator:number)=>denominator?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(numerator/denominator):'—'

function GrowthMetrics({ actions, navigation }: { actions: ReactNode; navigation: ReactNode }) {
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
  const conversion = summary?.conversionRate == null ? '—' : asPercent(summary.conversionRate, 100)
  const principalMetrics = [
    { label: 'Novas oportunidades', value: remote.data ? summary?.added ?? count('added') : '—', Icon: Waypoints },
    { label: 'Valor dos ganhos', value: summary ? money(summary.wonValue) : '—', Icon: CircleDollarSign },
    { label: 'Taxa de conversão', value: conversion, Icon: TrendingUp },
    { label: 'Valor em aberto', value: summary ? money(summary.opportunityValue) : '—', Icon: ChartNoAxesCombined },
  ]

  return <section className="growth-stack growth-report" aria-label="Indicadores comerciais">
    <header className="page-heading growth-heading growth-report-heading">
      <h1>Abelha Growth</h1>
      <dl className="growth-metrics" aria-label="Indicadores do período" aria-busy={remote.loading}>
        {principalMetrics.map(({ label, value, Icon }) => <div key={label}>
          <span className="growth-metric-icon" aria-hidden="true"><Icon size={18}/></span>
          <dt>{label}</dt><dd>{value}</dd>
        </div>)}
      </dl>
      {actions}
    </header>
    <div className="growth-report-toolbar">
      {navigation}
      <fieldset className="growth-report-period">
        <legend className="sr-only">Período dos indicadores em horário de Brasília</legend>
        <label>Início<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label>Fim<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>
      </fieldset>
    </div>
    {!validPeriod && <p className="growth-period-note" role="status">Informe início e fim em um intervalo de até um ano.</p>}
    {remote.error ? <ErrorState message={remote.error} retry={remote.reload}/> : remote.loading && !remote.data ? <LoadingState/> : remote.data && <>
      <div className="growth-report-grid">
        <section className="crm-panel growth-editor">
          <h2>Atividade comercial</h2>
          <p>Oportunidades com cada tipo de atividade no período.</p>
          {activity.some(item => item.value > 0) ? <ul className="growth-activity">{activity.map((item,index)=><li key={item.label}>
            <span>{item.label}</span><i aria-hidden="true" data-series={index < 3 ? 'contact' : 'result'}><b style={{ width: item.value / peak * 100 + '%' }}/></i>
            <strong>{item.value}</strong>
          </li>)}</ul> : <p className="growth-activity-empty">Nenhuma atividade comercial no período.</p>}
        </section>
        <section className="crm-panel growth-editor">
          <header className="growth-conversion-heading">
            <h2>Conversão por grupo</h2>
            <label>Agrupar por<select value={dimension} onChange={e=>setDimension(e.target.value as typeof dimension)}><option value="service">Serviço</option><option value="niche">Nicho</option><option value="strategy">Estratégia</option></select></label>
          </header>
          <p>Oportunidades criadas e ganhas no intervalo.</p>
          {[...groups].map(([name,group])=>{
            const base=group.filter(row=>row.kinds.includes('added'))
            const won=base.filter(row=>row.kinds.includes('won')).length
            return <div className="growth-conversion-row" key={name}>
              <strong>{name}</strong><span>{won} de {base.length} · {asPercent(won,base.length)}</span>
              {base.length > 0 && <progress max={base.length} value={won} aria-label={'Conversão de ' + name}/>}
            </div>
          })}
          {!groups.size && <p className="growth-activity-empty">Sem oportunidades com atividade no período.</p>}
        </section>
      </div>
      <dl className="growth-metrics growth-metrics-secondary" aria-label="Outros indicadores">
        {[
          ['Negociações em andamento', summary?.active ?? '—'],
          ['Follow-ups pendentes', summary?.pending ?? remote.data.pending],
          ['Propostas aceitas', summary?.acceptedProposals ?? '—'],
          ['Taxa de resposta', asPercent(countPair('sent', 'reply'), count('sent'))],
        ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <details className="growth-report-method">
        <summary>Como os indicadores são calculados</summary>
        <p>As datas seguem o horário de Brasília. Negociações em andamento, valor em aberto e follow-ups pendentes mostram a situação atual.</p>
        <p>A taxa de conversão é a proporção de negócios ganhos entre os ganhos e perdidos no período. A taxa de resposta acompanha as abordagens que receberam retorno no intervalo.</p>
      </details>
    </>}
  </section>
}

export default function GrowthPage(props:Props){
  const {record,onOpportunity,onPipeline,onAgenda,onClient,onSearch,onProposal,onQuote}=props
  const [tab,setTab]=useState<(typeof growthTabs)[number]['label']>('Plano de ação')
  const restoreTabFocus = useRef(false)
  const library=useRemote<Library>(record||tab==='Biblioteca'?growthPath+'/templates':null)
  const detail=useRemote<Detail>(record?growthPath+'/opportunities/'+encodeURIComponent(record):null)
  const actions = <div className="growth-actions">
    <button className="button button-secondary" onClick={()=>onAgenda()}><CalendarDays aria-hidden="true" size={17}/> Agenda</button>
    <button className="button button-primary" onClick={()=>onSearch()}><Radar aria-hidden="true" size={17}/> Buscar leads</button>
  </div>
  const navigation = <div className="growth-view-tabs" aria-label="Visões do Growth" role="group">
    {growthTabs.map(({ label, Icon }) => <button key={label} type="button" aria-pressed={!record && tab === label}
      ref={button => {
        if (button && !record && tab === label && restoreTabFocus.current) {
          restoreTabFocus.current = false
          button.focus({ preventScroll: true })
        }
      }}
      onClick={event => {
        const changesLayout = (!record && tab === 'Indicadores') !== (label === 'Indicadores')
        restoreTabFocus.current = changesLayout && event.currentTarget === document.activeElement
        setTab(label)
        if (record) onOpportunity()
      }}><Icon size={16} aria-hidden="true"/>{label}</button>)}
  </div>

  if (!record && tab === 'Indicadores') {
    return <div className="module-page growth-page"><GrowthMetrics actions={actions} navigation={navigation}/></div>
  }

  return <div className="module-page growth-page">
    <header className="page-heading growth-heading">
      <div><h1>Abelha Growth</h1><p className="page-subtitle">Planeje os próximos contatos e acompanhe cada oportunidade.</p></div>
      {actions}
    </header>
    {navigation}
    {record ? detail.error||library.error ? <ErrorState message={detail.error||library.error||''} retry={()=>{detail.reload();library.reload()}}/>:
      detail.data&&library.data?<GrowthOpportunity key={`${record}:${props.initialTool ?? ''}`} detail={detail.data} library={library.data} initialLead={props.initialLead} initialProfile={props.initialProfile} initialTool={props.initialTool}
        onPipeline={()=>onPipeline(record)} onClient={()=>onClient(detail.data!.client_id)} onAgenda={onAgenda}
        onQuote={onQuote?()=>onQuote(record):undefined} canPropose={props.canPropose} onProposal={onProposal}/>:<LoadingState/>
      :tab==='Biblioteca'?library.error?<ErrorState message={library.error} retry={library.reload}/>:library.data?<GrowthLibrary library={library.data} onRefresh={library.reload} onSearch={onSearch}/>:<LoadingState/>
      :<GrowthPlan onOpportunity={onOpportunity} onPipeline={()=>onPipeline()}/>}
  </div>
}
