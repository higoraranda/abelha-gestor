import { useRef, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { localDateTimeToIso } from '@/lib/time'
import { safeLink } from './leadIntelligence'
import { STAGE_LABELS } from '@/types/crm'
import { documentTitles, eventTitles, formatDate, formatError, growthPath, growthTools, magnetOptions, manualPriorityLabels, toneOptions, type Detail, type DocumentKind, type Event, type GrowthTool, type Library, type ManualPriority } from './growthTypes'

const stages: Record<string,string> = { waiting:'Aguardando primeiro envio', active:'Em acompanhamento', paused:'Pausada', review:'Revisar após resposta', complete:'Completa', cancelled:'Cancelada' }
const interactionKinds = ['sent','reply','no_reply','meeting','refused','no_contact']
const channels = { email: 'E-mail', whatsapp: 'WhatsApp', instagram: 'Instagram' }
const purposes = { first: 'Primeira abordagem', follow_up: 'Follow-up', resume: 'Retomada de negociação', proposal: 'Apresentação de proposta', objection: 'Resposta a objeção' }
const dimensions: Record<string,string> = { problem:'Sinal de necessidade', fit:'Afinidade com o serviço', timing:'Recência', contact:'Canal público', evidence:'Fontes' }
const proposalStatus: Record<string,string> = { draft:'Rascunho', published:'Publicada', accepted:'Aceita', refused:'Recusada', revoked:'Revogada', expired:'Expirada' }
const secondary = 'button button-secondary'
const primary = 'button button-primary'
type Props = {detail:Detail;library:Library;initialLead?:string;initialProfile?:string;initialTool?:GrowthTool;onPipeline:()=>void;onClient:()=>void;onAgenda:(id?:string)=>void;onQuote?:()=>void;canPropose:boolean;onProposal?:(id:string)=>void}

function evidenceList(title:string, evidence:Detail['diagnosis']['facts']) {
  return <div><h3>{title}</h3>{evidence.length?<ul>{evidence.map((item,index)=>{
    const url=safeLink(item.url)
    return <li key={item.kind+index}>{item.fact} {url&&<a href={url} target="_blank" rel="noopener noreferrer">Fonte{item.publishedOn?' · '+item.publishedOn:''}</a>}</li>
  })}</ul>:<p>Sem evidências registradas nesta categoria.</p>}</div>
}

function exportText(body:string) {
  const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url;link.download='material-abelha.txt';link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),0)
}

export default function GrowthOpportunity({detail,library,initialLead,initialProfile,initialTool,onPipeline,onClient,onAgenda,onQuote,canPropose,onProposal}:Props) {
  const [tab,setTab]=useState<GrowthTool>(initialTool==='Material'&&!library.magnets?'Diagnóstico':initialTool??'Diagnóstico')
  const [profile,setProfile]=useState(library.templates.find(item=>item.kind==='profile'&&item.id===initialProfile)?.id??detail.profile_id??'')
  const [lead,setLead]=useState(detail.leads.find(item=>item.id===initialLead)?.id??detail.lead_id??'')
  const [playbook,setPlaybook]=useState(library.templates.find(item=>item.kind==='playbook'&&item.name===detail.strategy)?.id??'')
  const strategy=library.templates.find(item=>item.kind==='playbook'&&item.id===playbook)?.data
  const selectedProfile=library.templates.find(item=>item.kind==='profile'&&item.id===profile)?.data
  const [service,setService]=useState<string | null>(null)
  const [tone,setTone]=useState('')
  const [purpose,setPurpose]=useState<keyof typeof purposes>('first')
  const [draftChannel,setDraftChannel]=useState<keyof typeof channels>('email')
  const [draftProposal,setDraftProposal]=useState('')
  const [manualPriority,setManualPriority]=useState<ManualPriority|''>(detail.manual_priority??'')
  const [commercialNote,setCommercialNote]=useState(detail.commercial_note??'')
  const [commercialService,setCommercialService]=useState(detail.commercial_service??'')
  const [audience,setAudience]=useState('lead')
  const [magnet,setMagnet]=useState('')
  const [objection,setObjection]=useState<string|null>(null)
  const [customObjection,setCustomObjection]=useState('')
  const [sequenceId,setSequenceId]=useState<string|null>(null)
  const [interaction,setInteraction]=useState('sent')
  const [channel,setChannel]=useState('email')
  const [note,setNote]=useState('')
  const [due,setDue]=useState('')
  const [interactionDue,setInteractionDue]=useState('')
  const [editing,setEditing]=useState<{event:Event;body:string}|null>(null)
  const [preview,setPreview]=useState(false)
  const [error,setError]=useState('')
  const [feedback,setFeedback]=useState('')
  const [busy,setBusy]=useState(false)
  const pending=useRef<{signature:string;id:string}|null>(null)
  const lock=useRef(false)
  const closed=['lost','won'].includes(detail.stage)
  const blocked=detail.blocked||detail.refused||closed
  const canChooseInteractionDue=!detail.sequence||['complete','cancelled'].includes(detail.sequence.status)
  const currentDocument:DocumentKind = tab==='Negociação'?'sales':tab==='Material'?'magnet':'approach'
  const history=detail.events.filter(event=>event.data.document===currentDocument)
  const contact=detail.diagnosis.publicContact
  const phone=contact?.phone?.replace(/\D/g,'')
  const email=contact?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)?contact.email:null
  const website=safeLink(detail.diagnosis.website)
  const source=safeLink(detail.diagnosis.source)
  const serviceDefault=detail.commercial_service||selectedProfile?.service||''
  const templates=(kind:string)=>library.templates.filter(item=>item.kind===kind)
  const selectedTone=tone||strategy?.tone||'consultative'
  const actualTone=selectedTone==='observed'&&!detail.lead_id?'consultative':selectedTone
  const actualMagnet=magnet||strategy?.magnet||magnetOptions[0]
  const actualObjection=objection??strategy?.objectionId??''
  const actualSequence=sequenceId??strategy?.sequenceId??''

  async function command(kind:string,data:Record<string,unknown>={}){
    if(lock.current)return
    lock.current=true;setBusy(true);setError('');setFeedback('')
    try{
      const signature=JSON.stringify([kind,data])
      if(pending.current?.signature!==signature)pending.current={signature,id:crypto.randomUUID()}
      const event=await api.post<Event>(growthPath+'/opportunities/'+detail.id+'/events',{kind,data,id:pending.current.id})
      pending.current=null;setFeedback(eventTitles[kind]+'.')
      if(event.data.document&&event.data.body!==undefined)setEditing({event,body:event.data.body})
      if(interactionKinds.includes(kind)){setNote('');setInteractionDue('')}
      if(kind==='plan_schedule'||kind==='resume')setDue('')
    }catch(error){setError(formatError(error))}
    finally{lock.current=false;setBusy(false)}
  }
  function commandWithDue(kind:string,value:string,data:Record<string,unknown>={}){
    try{void command(kind,{...data,dueAt:value?localDateTimeToIso(value):undefined})}
    catch(error){setError(formatError(error))}
  }
  function record(event:FormEvent){
    event.preventDefault()
    const data={note,channel}
    if(canChooseInteractionDue&&['meeting','no_reply'].includes(interaction))commandWithDue(interaction,interactionDue,data)
    else void command(interaction,data)
  }
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);setError('');setFeedback('Texto copiado.')}
    catch(error){setError(formatError(error))}
  }
  function generate(event:FormEvent){
    event.preventDefault();setPreview(false)
    void command('generate',{document:currentDocument,service:service??serviceDefault,profileId:profile||null,
      tone:actualTone,purpose,channel:draftChannel,audience,model:actualMagnet,proposalId:draftProposal||null,
      objectionId:currentDocument==='sales'?actualObjection||null:null,objection:customObjection})
  }
  function switchTab(value:GrowthTool){setTab(value);setEditing(null);setPreview(false);setError('');setFeedback('')}
  return <section className="growth-stack" aria-label="Oportunidade comercial">
    <header className="crm-panel growth-context">
      <div><p>{detail.client_name} · {STAGE_LABELS[detail.stage]}</p><h2>{detail.title}</h2>{detail.blocked&&<p role="status">Cliente solicitou não receber contato.</p>}{detail.refused&&!detail.blocked&&<p role="status">Registre uma resposta ou reunião se o cliente retomar o contato.</p>}</div>
      <div className="growth-actions"><button className={secondary} onClick={onClient}>Cliente</button><button className={secondary} onClick={onPipeline}>Pipeline</button>
        {onQuote&&!closed&&<button className={primary} onClick={onQuote}>{canPropose?'Criar proposta':'Abrir calculadora'}</button>}</div>
    </header>
    <details className="crm-panel growth-details" open={profile!== (detail.profile_id??'')||lead!== (detail.lead_id??'')}>
      <summary>Perfil, evidência e playbook</summary>
      <form className="crm-form growth-form-content" onSubmit={event=>{event.preventDefault();void command('configure',{profileId:profile||null,leadId:lead||null,playbookId:playbook||null})}}>
        <div className="crm-form-grid">
          <label>Perfil<select value={profile} onChange={e=>setProfile(e.target.value)}><option value="">Selecionar perfil</option>{templates('profile').map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Resultado do Busca Lead<select value={lead} onChange={e=>setLead(e.target.value)}><option value="">Selecionar evidência</option>{detail.leads.map(item=><option value={item.id} key={item.id}>{item.name} · {item.source}</option>)}</select></label>
          <label>Playbook<select value={playbook} onChange={e=>{
            const item=templates('playbook').find(item=>item.id===e.target.value)
            setPlaybook(e.target.value);setTone('');setMagnet('');setObjection(null);setSequenceId(null)
            if(item?.data.profileId)setProfile(item.data.profileId)
          }}><option value="">Selecionar playbook</option>{templates('playbook').map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        </div>
        {strategy?.questions&&<p><strong>Descoberta</strong> {strategy.questions}</p>}
        {strategy?.arguments&&<p><strong>Argumentos</strong> {strategy.arguments}</p>}
        <div className="growth-actions"><button className={primary} disabled={busy}>Salvar contexto</button></div>
      </form>
    </details>
    <div className="crm-tabs growth-tabs" role="group" aria-label="Ferramentas da oportunidade">
      {growthTools.filter(value=>value!=='Material'||library.magnets).map(value=>
        <button key={value} aria-pressed={tab===value} disabled={busy} onClick={()=>switchTab(value)}>{value}</button>)}
    </div>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {feedback&&<p role="status" className="form-success">{feedback}</p>}
    {tab==='Diagnóstico'&&<div className="crm-panel growth-editor growth-diagnosis">
      <h2>Diagnóstico comercial</h2>
      <dl className="growth-facts">
        <div><dt>Origem</dt><dd>{detail.lead_id ? 'Busca Lead' : 'Cadastro no CRM'}{source && <> · <a href={source} target="_blank" rel="noopener noreferrer">Consultar fonte</a></>}</dd></div>
        <div><dt>Localização</dt><dd>{detail.diagnosis.address || 'Sem localização na evidência vinculada'}</dd></div>
        <div><dt>Serviço em avaliação</dt><dd>{detail.commercial_service || detail.profile?.service || 'Sem serviço definido'}</dd></div>
        {detail.profile?.niche && <div><dt>Nicho do perfil comercial</dt><dd>{detail.profile.niche}</dd></div>}
        <div><dt>Canais públicos na evidência</dt><dd>
          {email && <span>{email}</span>}{phone && <span>{contact?.phone}</span>}
          {website && <a href={website} target="_blank" rel="noopener noreferrer">Site</a>}
          {!email && !phone && !website && 'Sem canal público na evidência vinculada'}
        </dd></div>
      </dl>
      {detail.diagnosis.score && <details>
        <summary>Aderência pelas evidências · {detail.diagnosis.score.value}/100</summary>
        <p>A nota pondera os sinais de necessidade, a afinidade com o serviço, a recência, os canais públicos e as fontes disponíveis.</p>
        <ul>{Object.entries(detail.diagnosis.score.dimensions ?? {}).map(([key,value])=><li key={key}>{dimensions[key] ?? key} · {value}/5</li>)}</ul>
      </details>}
      {evidenceList('Identidade e fatos registrados',detail.diagnosis.facts)}
      {evidenceList('Demanda explícita',detail.diagnosis.explicit)}
      {evidenceList('Observações',detail.diagnosis.observations)}
      <div><h3>Hipótese comercial</h3><p>{detail.diagnosis.inference} {detail.diagnosis.benefit}</p></div>
      <div><h3>Pontos a confirmar</h3><p>{detail.diagnosis.unknown}</p><ul>{detail.diagnosis.questions.map(value=><li key={value}>{value}</li>)}</ul></div>
      <div><h3>Próximo passo</h3><p>{detail.diagnosis.next}</p></div>
    </div>}
    {tab==='Diagnóstico'&&<form className="crm-panel crm-form growth-editor" onSubmit={event=>{
      event.preventDefault();void command('set_priority',{priority:manualPriority||null,note:commercialNote,service:commercialService})
    }}>
      <h2>Avaliação comercial</h2>
      <label>Prioridade manual<select value={manualPriority} onChange={event=>setManualPriority(event.target.value as typeof manualPriority)}>
        <option value="">Automática</option>{Object.entries(manualPriorityLabels).map(([value,label])=><option value={value} key={value}>{label}</option>)}
      </select></label>
      <label>Serviço potencial<input placeholder={detail.profile?.service || 'Por exemplo, automação de atendimento'} maxLength={240} value={commercialService} onChange={event=>setCommercialService(event.target.value)} /></label>
      <label>Notas comerciais<textarea rows={3} maxLength={1600} value={commercialNote} onChange={event=>setCommercialNote(event.target.value)} /></label>
      <div className="growth-actions"><button className={primary} disabled={busy}>Salvar avaliação</button></div>
    </form>}
    {tab==='Acompanhamento'&&<>
      <div className="crm-panel growth-editor growth-stack">
        <div className="growth-section-heading"><div><h2>Próximo contato</h2><p>{detail.sequence?stages[detail.sequence.status]:'Cadência ainda não vinculada.'}</p></div><button className={secondary} onClick={()=>onAgenda(detail.reminder_id??undefined)}>Abrir Agenda</button></div>
        {detail.due_at && <p>Prazo <time dateTime={detail.due_at}>{formatDate(detail.due_at)}</time></p>}
        {detail.sequence?.messages?.[detail.sequence.step]&&<p>{detail.sequence.messages[detail.sequence.step]}</p>}
        {!blocked && <form className="crm-form" onSubmit={event=>{event.preventDefault();commandWithDue('plan_schedule',due)}}>
          <label>Data do follow-up (Brasília)<input type="datetime-local" required value={due} onChange={event=>setDue(event.target.value)} /></label>
          <div className="growth-actions"><button className={secondary} disabled={busy}>{detail.due_at?'Reagendar follow-up':'Agendar follow-up'}</button>
            {detail.due_at&&<><button type="button" className={secondary} disabled={busy} onClick={()=>void command('plan_complete')}>Concluir follow-up</button>
              <button type="button" className={secondary} disabled={busy} onClick={()=>void command('plan_dismiss')}>Dispensar follow-up</button></>}
          </div>
        </form>}
        {library.sequences&&!blocked&&<div className="crm-form">
          {(!detail.sequence||['complete','cancelled'].includes(detail.sequence.status))&&<>
            <label>Sequência<select value={actualSequence} onChange={e=>setSequenceId(e.target.value)}><option value="">Cadência sugerida · 0, 3, 7 e 14 dias</option>{templates('sequence').map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
            <div className="growth-actions"><button className={secondary} disabled={busy} onClick={()=>void command('enroll',{templateId:actualSequence||null})}>Vincular sequência</button></div>
          </>}
          {detail.sequence&&['waiting','active','paused','review'].includes(detail.sequence.status)&&<>
            <div className="growth-actions">
              {detail.sequence.status==='active'&&<button className={secondary} disabled={busy} onClick={()=>void command('pause')}>Pausar sequência</button>}
              {['paused','review'].includes(detail.sequence.status)&&<button className={secondary} disabled={busy} onClick={()=>commandWithDue('resume',due)}>Retomar sequência</button>}
              <button className={secondary} disabled={busy} onClick={()=>void command('cancel')}>Cancelar sequência</button>
            </div>
          </>}
        </div>}
      </div>
      <form className="crm-panel crm-form growth-editor" onSubmit={record}>
        <h2>Registrar interação</h2>
        <div className="crm-form-grid"><label>Interação<select value={interaction} onChange={e=>setInteraction(e.target.value)}>{interactionKinds.map(value=><option key={value} value={value} disabled={blocked&&value==='sent'}>{eventTitles[value]}</option>)}</select></label>
          {interaction==='sent'&&<label>Canal<select value={channel} onChange={e=>setChannel(e.target.value)}>{Object.entries(channels).map(([value,label])=><option value={value} key={value}>{label}</option>)}<option value="other">Outro</option></select></label>}</div>
        <label>O que aconteceu?<textarea rows={2} maxLength={1600} value={note} onChange={e=>setNote(e.target.value)}/></label>
        {canChooseInteractionDue&&!detail.blocked&&['meeting','no_reply'].includes(interaction)&&<label>Próxima ação (Brasília)<input type="datetime-local" value={interactionDue} onChange={e=>setInteractionDue(e.target.value)}/></label>}
        <div className="growth-actions"><button className={primary} disabled={busy||(blocked&&interaction==='sent')}>Confirmar registro</button></div>
      </form>
      <div className="crm-panel growth-list"><h2 className="growth-list-title">Histórico de acompanhamento</h2>
        {detail.events.filter(event=>!event.data.document).map(event=><div className="growth-row" key={event.id}><div><strong>{eventTitles[event.kind]}</strong>{event.data.note&&<p>{event.data.note}</p>}</div><time dateTime={event.at}>{formatDate(event.at)}</time></div>)}
        {!detail.events.some(event=>!event.data.document)&&<p className="growth-empty">Nenhuma interação registrada.</p>}
      </div>
    </>}
    {['Abordagem','Negociação','Material'].includes(tab)&&<>
      <form className="crm-panel crm-form growth-editor" onSubmit={generate}>
        <h2>{documentTitles[currentDocument]}</h2>
        <p>Rascunho criado por regras e dados registrados. Revise antes de usar.</p>
        <div className="crm-form-grid">
          <label>Serviço<input required value={service??serviceDefault} maxLength={240} onChange={e=>setService(e.target.value)}/></label>
          {currentDocument==='approach'&&<><label>Tom<select value={actualTone} onChange={e=>setTone(e.target.value)}>{Object.entries(toneOptions).map(([key,label])=><option key={key} value={key} disabled={key==='observed'&&!detail.lead_id}>{label}</option>)}</select></label>
            <label>Canal<select value={draftChannel} onChange={e=>setDraftChannel(e.target.value as typeof draftChannel)}>{Object.entries(channels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
            <label>Objetivo<select value={purpose} onChange={e=>setPurpose(e.target.value as typeof purpose)}>{Object.entries(purposes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></>}
          {currentDocument==='sales'&&<label>Objeção<select value={actualObjection} onChange={e=>setObjection(e.target.value)}><option value="">Informar manualmente</option>{templates('objection').map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label>}
          {currentDocument==='magnet'&&<><label>Modelo<select value={actualMagnet} onChange={e=>setMagnet(e.target.value)}>{magnetOptions.map(value=><option key={value}>{value}</option>)}</select></label>
            <label>Personalizar para<select value={audience} onChange={e=>setAudience(e.target.value)}><option value="lead">Empresa</option><option value="service">Serviço</option><option value="profile" disabled={!profile}>Perfil</option></select></label></>}
        </div>
        {currentDocument==='approach'&&purpose==='proposal'&&detail.proposals.length>0&&<label>Proposta<select value={draftProposal} onChange={event=>setDraftProposal(event.target.value)}>
          <option value="">Usar a proposta mais recente</option>{detail.proposals.map(item=><option value={item.id} key={item.id}>{item.title}</option>)}
        </select></label>}
        {((currentDocument==='sales'&&!actualObjection)||(currentDocument==='approach'&&purpose==='objection'))&&<label>Qual objeção surgiu?<input value={customObjection} maxLength={240} onChange={e=>setCustomObjection(e.target.value)}/></label>}
        <div className="growth-actions">
          <button className={primary} disabled={busy||(currentDocument==='approach'&&blocked)}>Preparar rascunho</button>
          {currentDocument==='approach'&&!blocked&&email&&<a className={secondary} href={'mailto:'+encodeURIComponent(email).replace('%40','@')}>Abrir e-mail comercial</a>}
          {currentDocument==='approach'&&!blocked&&phone&&phone.length>=10&&<a className={secondary} href={'https://wa.me/'+(phone.length<=11?'55':'')+phone} target="_blank" rel="noopener noreferrer">Abrir WhatsApp comercial</a>}
        </div>
      </form>
      {editing&&<div className="crm-panel crm-form growth-editor">
        <div className="growth-section-heading"><h2>{preview?'Prévia':'Editor'}</h2><button className={secondary} aria-pressed={preview} onClick={()=>setPreview(!preview)}>{preview?'Editar':'Prévia'}</button></div>
        {preview?<article className="growth-preview">{editing.body}</article>:<label>Texto da versão<textarea rows={13} maxLength={16000} value={editing.body} onChange={e=>setEditing({...editing,body:e.target.value})}/></label>}
        <div className="growth-actions"><button className={primary} disabled={busy||!editing.body.trim()} onClick={()=>void command('save',{document:currentDocument,parent:editing.event.id,body:editing.body})}>Salvar versão</button>
          <button className={secondary} onClick={()=>void copy(editing.body)}>Copiar</button>
          {currentDocument==='magnet'&&<button className={secondary} onClick={()=>exportText(editing.body)}>Exportar texto</button>}</div>
      </div>}
      <div className="crm-panel growth-list"><h2 className="growth-list-title">Histórico de versões</h2>
        {history.map(event=><div className="growth-row" key={event.id}><div><strong>{eventTitles[event.kind]}</strong><p>{formatDate(event.at)}</p></div>
          <button className={secondary} onClick={()=>{setEditing({event,body:event.data.body??''});setPreview(false)}}>Abrir versão</button></div>)}
        {!history.length&&<p className="growth-empty">Nenhum rascunho salvo.</p>}
      </div>
    </>}
    {!!detail.proposals.length&&<div className="crm-panel growth-list"><h2 className="growth-list-title">Propostas desta oportunidade</h2>
      {detail.proposals.map(proposal=><div className="growth-row" key={proposal.id}><div><strong>{proposal.title}</strong>{proposal.status&&<p>{proposalStatus[proposal.status]}</p>}</div>{onProposal&&<button className={secondary} onClick={()=>onProposal(proposal.id)}>Abrir proposta</button>}</div>)}
    </div>}
  </section>
}
