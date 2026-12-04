import { useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatError, growthPath, magnetOptions, templateTitles, toneOptions, type Kind, type Library, type Template, type TemplateData } from './growthTypes'

const fields = [
  ['niche','Nicho'],['city','Município'],['state','UF'],['region','Região'],['profile','Características'],
  ['needs','Necessidades'],['advantages','Diferenciais'],['evidence','Evidências desejadas'],['disqualification','Desqualificação'],
  ['channels','Canais preferenciais'],['objective','Objetivo'],
] as const

const profiles = [
  ['Sites institucionais','Empresas locais','Site institucional','Validar como os clientes encontram informações e fazem contato.'],
  ['Automação de atendimento','Clínicas','Automação de atendimento','Identificar etapas repetitivas na triagem ou no agendamento.'],
  ['CRM e ERP','Serviços B2B','CRM e ERP personalizados','Mapear a passagem de informações entre comercial e operação.'],
  ['Integrações empresariais','Empresas de serviços','Integração de sistemas','Validar como a equipe transfere dados entre ferramentas.'],
  ['Plataformas SaaS','Empresas de tecnologia','Desenvolvimento SaaS','Definir o fluxo crítico e os critérios de um piloto.'],
]
const objections = [
  ['Está muito caro','O que pesa mais na comparação: investimento inicial, recorrência ou escopo? Podemos revisar prioridades e dependências antes de ajustar a proposta.'],
  ['Já utilizo outro sistema','O que funciona bem hoje? Podemos avaliar integração e continuidade com base nas etapas que você considera prioritárias.'],
  ['Preciso conversar com meu sócio','Que informação ajudaria vocês a decidir? Posso registrar o escopo discutido e as dúvidas que ficaram.'],
  ['Não tenho interesse agora','Entendido, obrigado pelo retorno. Você prefere encerrar o contato ou definir outra data?'],
  ['Não sei se preciso de automação','Qual tarefa se repete e quais exceções exigem julgamento? Podemos avaliar uma rotina antes de decidir.'],
  ['Prefiro fazer manualmente','Quais partes do fluxo manual são importantes para você? Podemos comparar alternativas preservando essas etapas.'],
]
const defaults: Record<Kind, {name:string;data:TemplateData}[]> = {
  profile: profiles.map(([name,niche,service,objective]) => ({name,data:{niche,service,objective}})),
  objection: objections.map(([name,response]) => ({name,data:{response}})),
  sequence: [{name:'Cadência consultiva',data:{offsets:[0,3,7,14],messages:['Pergunta inicial','Retomada breve','Recurso pertinente','Encerramento educado']}}],
  playbook: [
    {name:'Presença digital local',data:{tone:'consultative',questions:'Como novos clientes encontram informações e falam com a empresa?',arguments:'Priorizar informações institucionais e um caminho claro de contato.',magnet:'Presença digital'}},
    {name:'Piloto de automação',data:{tone:'direct',questions:'Qual tarefa se repete e quais exceções exigem atenção?',arguments:'Comparar o esforço atual com um piloto pequeno e bem delimitado.',magnet:'Automação'}},
  ],
}

function TemplateForm({ draft, library, onSaved, onCancel }: { draft:Template;library:Library;onSaved:()=>void;onCancel:()=>void }) {
  const [name,setName] = useState(draft.name)
  const [data,setData] = useState(draft.data)
  const [days,setDays] = useState(draft.data.offsets?.join(', ') ?? '')
  const [lines,setLines] = useState(draft.data.messages?.join('\n') ?? '')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const set = (key:keyof TemplateData,value:string) => setData(current=>({...current,[key]:value}))
  const {kind} = draft
  async function save(event:FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await api.post(growthPath+'/templates',{...draft,name,data:kind==='sequence' ? {...data,offsets:days.split(',').map(value=>value.trim() === '' ? null : Number(value)),messages:lines.split('\n')} : data})
      onSaved()
    } catch (error) { setError(formatError(error)) }
    finally { setBusy(false) }
  }
  return <form className="crm-panel crm-form growth-editor" onSubmit={save}>
    <label>Nome<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
    {kind==='profile' && <>
      <div className="crm-form-grid">
        <label>Catálogo de serviços<select value={data.serviceId??''} onChange={e=>{
          const item=library.services.find(service=>service.id===e.target.value)
          setData({...data,serviceId:item?.id??null,service:item?.name??data.service})
        }}><option value="">Serviço personalizado</option>{library.services.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label>Serviço<input required maxLength={240} value={data.service??''} onChange={e=>set('service',e.target.value)}/></label>
        {fields.slice(0,4).map(([key,label])=><label key={key}>{label}<input required={key==='niche'} maxLength={key==='state'?2:80} value={data[key]??''} onChange={e=>set(key,e.target.value)}/></label>)}
      </div>
      <details open={Boolean(draft.revision)}><summary>Critérios e estratégia</summary><div className="crm-form-grid growth-form-content">
        {fields.slice(4).map(([key,label])=><label key={key}>{label}<textarea rows={2} maxLength={500} value={data[key]??''} onChange={e=>set(key,e.target.value)}/></label>)}
      </div></details>
    </>}
    {kind==='sequence' && <><label>Dias após o primeiro envio<input required value={days} onChange={e=>setDays(e.target.value)} placeholder="0, 3, 7, 14"/></label>
      <label>Orientação de cada etapa, uma por linha<textarea required rows={4} value={lines} onChange={e=>setLines(e.target.value)}/></label></>}
    {kind==='objection' && <label>Resposta sugerida<textarea required maxLength={1800} rows={4} value={data.response??''} onChange={e=>set('response',e.target.value)}/></label>}
    {kind==='playbook' && <>
      <div className="crm-form-grid">{([['profileId','profile','Perfil'],['sequenceId','sequence','Sequência'],['objectionId','objection','Objeção']] as const).map(([key,type,label])=>
        <label key={key}>{label}<select value={data[key]??''} onChange={e=>set(key,e.target.value)}><option value="">Escolher depois</option>{library.templates.filter(item=>item.kind===type).map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>)}
        <label>Abordagem<select value={data.tone??'consultative'} onChange={e=>set('tone',e.target.value)}>{Object.entries(toneOptions).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
        <label>Material sugerido<select value={data.magnet??''} onChange={e=>set('magnet',e.target.value)}><option value="">Escolher depois</option>{magnetOptions.map(value=><option key={value}>{value}</option>)}</select></label>
      </div>
      <label>Perguntas de descoberta<textarea rows={2} maxLength={1600} value={data.questions??''} onChange={e=>set('questions',e.target.value)}/></label>
      <label>Argumentos<textarea rows={2} maxLength={1600} value={data.arguments??''} onChange={e=>set('arguments',e.target.value)}/></label>
    </>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    <footer className="growth-actions"><button type="button" className="button button-secondary" disabled={busy} onClick={onCancel}>Cancelar</button><button className="button button-primary" disabled={busy}>Salvar modelo</button></footer>
  </form>
}

export default function GrowthLibrary({library,onRefresh,onSearch}:{library:Library;onRefresh:()=>void;onSearch:(profile?:string)=>void}) {
  const [kind,setKind] = useState<Kind>('profile')
  const [draft,setDraft] = useState<Template|null>(null)
  const create = (name='',data:TemplateData=kind==='playbook'?{tone:'consultative'}:{}) => setDraft({id:crypto.randomUUID(),kind,name,data,revision:0})
  return <section aria-label="Biblioteca comercial" className="growth-stack">
    <div className="growth-section-heading"><h2>Biblioteca comercial</h2><button className="button button-primary" onClick={()=>create()}>Novo modelo</button></div>
    <div className="crm-tabs growth-tabs" aria-label="Tipos de modelo" role="group">{(Object.keys(templateTitles) as Kind[]).filter(key=>library.sequences||key!=='sequence').map(key=><button key={key} aria-pressed={kind===key} onClick={()=>{setKind(key);setDraft(null)}}>{templateTitles[key]}</button>)}</div>
    {draft && <TemplateForm key={draft.id} draft={draft} library={library} onCancel={()=>setDraft(null)} onSaved={()=>{setDraft(null);onRefresh()}}/>}
    <div className="crm-panel growth-list">
      {library.templates.filter(item=>item.kind===kind).map(item=><div className="growth-row" key={item.id}><div><strong>{item.name}</strong><p>{item.kind==='profile'?[item.data.niche,item.data.service].filter(Boolean).join(' · '):item.kind==='sequence'?item.data.offsets?.map(day=>'Dia '+day).join(' · '):''}</p></div><div className="growth-actions">
        <button className="button button-secondary button-small" onClick={()=>setDraft(item)}>Editar</button>{kind==='profile'&&<button className="button button-primary button-small" onClick={()=>onSearch(item.id)}>Usar no Busca Lead</button>}
      </div></div>)}
      {!library.templates.some(item=>item.kind===kind)&&<p className="growth-empty">Salve um modelo novo ou comece com uma sugestão.</p>}
    </div>
    <details className="crm-panel growth-details"><summary>Sugestões editáveis</summary><div className="growth-actions growth-form-content">{defaults[kind].map(item=><button key={item.name} className="button button-secondary" onClick={()=>create(item.name,item.data)}>{item.name}</button>)}</div></details>
  </section>
}
