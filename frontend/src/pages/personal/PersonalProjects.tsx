import { useState } from 'react'
import { ArrowLeft, ChevronRight, Circle, Plus, CheckCircle2, Trash2, TriangleAlert } from 'lucide-react'
import { useRemote } from '@/hooks/useRemote'
import { api } from '@/lib/api'
import { civilDate } from '@/types/crm'
import type { PersonalProject, ProjectDetails, ProjectMilestone } from '@/types/personal'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'
import Modal from '@/components/ui/Modal'
import {deleteConfirmedProject,hasProjectDeletionConfirmation} from '@/lib/projectDeletion'

import ProjectBoard from './ProjectBoard'
import '../DashboardPage.css'
import './PersonalWorkspace.css'
import ProjectRoadmap from './ProjectRoadmap'
import { projectStageLabels as STATUSES, projectStageLabel } from '@/lib/personalProjectStatus'
export default function PersonalProjects({focusId,onOpen,beta=false}:{focusId?:string;onOpen:(id?:string)=>void;beta?:boolean}) {
  const projects=useRemote<PersonalProject[]>(focusId?null:'/api/v1/personal/projects')
  const [creating,setCreating]=useState(false)
  if(focusId)return <ProjectDetail showStages={!beta} id={focusId} onBack={()=>onOpen()}/>
  return <div className="module-page overview-v202 personal-v203">
    <header className="page-heading">
      <h1>Projetos</h1>
      {!!projects.data?.length && <button className="button button-primary" onClick={() => setCreating(true)}><Plus size={17} aria-hidden="true"/> Novo projeto</button>}
    </header>
    {projects.loading && !projects.data ? <LoadingState/> : projects.error ? <ErrorState message={projects.error} retry={projects.reload}/> :
      !projects.data?.length ? <section className="crm-panel">
        <EmptyState title="Um lugar para seus projetos" text="Cadastre um projeto para organizar as próximas ações.">
          <button className="button button-primary" onClick={() => setCreating(true)}><Plus size={17} aria-hidden="true"/> Novo projeto</button>
        </EmptyState>
      </section> : beta ? <section className="crm-panel personal-section" aria-labelledby="personal-project-directory">
        <div className="personal-row"><h2 id="personal-project-directory">Seus projetos</h2><span className="status-pill">{projects.data.length} {projects.data.length === 1 ? 'projeto' : 'projetos'}</span></div>
        <ul className="personal-project-list">{projects.data.map(project => <li key={project.id}>
          <button type="button" className="overview-queue-item" aria-label={project.name} onClick={() => onOpen(project.id)}>
            <span className="personal-project-title">
              <strong>{project.name}</strong>
              {project.next_step && <small className="personal-project-description">{project.next_step}</small>}
              {project.current_milestone && <small>Marco pendente · {project.current_milestone}</small>}
            </span>
            <span className="status-pill personal-project-status">{projectStageLabel(project.status)}</span>
            <ChevronRight size={16} aria-hidden="true"/>
          </button>
        </li>)}</ul>
      </section> : <ProjectBoard projects={projects.data} onOpen={onOpen}/>}
    {creating && <NewProject onClose={() => setCreating(false)} onSaved={id => { setCreating(false); onOpen(id) }}/>}
  </div>
}

function NewProject({onClose,onSaved}:{onClose:()=>void;onSaved:(id:string)=>void}) {
  const [form,setForm]=useState({name:'',description:'',next_step:''});const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{const result=await api.post<PersonalProject>('/api/v1/personal/projects',form);onSaved(result.id)}catch(error){setError(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
  return <Modal title="Novo projeto" onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}><label>Nome<input required maxLength={240} autoFocus value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>Descrição<textarea rows={3} maxLength={10000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label><label>Próxima ação<input maxLength={2000} value={form.next_step} onChange={e=>setForm({...form,next_step:e.target.value})}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>{busy?'Salvando…':'Criar projeto'}</button></footer></form></Modal>
}
function ProjectDetail({id,onBack,showStages}:{id:string;onBack:()=>void;showStages:boolean}) {
  const remote=useRemote<ProjectDetails>('/api/v1/personal/projects/'+id);const [editor,setEditor]=useState<'milestone'|'decision'|null>(null);const [deleting,setDeleting]=useState(false)
  const [reviewing,setReviewing]=useState<ProjectMilestone|null>(null)
  const [reviewBusy,setReviewBusy]=useState(false)
  const [reviewError,setReviewError]=useState('')
  if(remote.loading&&!remote.data)return <LoadingState/>
  if(remote.error)return <ErrorState message={remote.error} retry={remote.reload}/>
  if(!remote.data)return null
  const {project,milestones}=remote.data
  const updates=remote.data.updates.filter(update=>update.kind==='decision'||update.kind==='milestone')
  const completed = milestones.filter(item => !!item.completed_at).length
  return <div className="module-page overview-v202 personal-v203">
    <button className="button button-secondary personal-project-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true"/> Todos os projetos</button>
    <header className="page-heading">
      <div><h1>{project.name}</h1>{project.description && <p className="page-subtitle">{project.description}</p>}</div>
      <span className="status-pill">{projectStageLabel(project.status)}</span>
    </header>
    {showStages && <ProjectRoadmap project={project}/>}
    <div className="personal-grid">
      <section className="crm-panel personal-section" aria-labelledby="project-next-step">
        <h2 id="project-next-step">O próximo passo</h2>
        {project.blockers?.trim() && <p className="project-board-blocker"><TriangleAlert size={16} aria-hidden="true"/><span>Bloqueio atual · {project.blockers}</span></p>}
        <ProjectState key={project.updated_at} project={project}/>
      </section>
      <section className="crm-panel personal-section" aria-labelledby="project-milestones">
        <div className="personal-row"><h2 id="project-milestones">Marcos do projeto</h2><button className="button button-secondary" onClick={() => setEditor('milestone')}>Adicionar marco</button></div>
        {milestones.length > 0 && <div className="personal-progress">
          <progress value={completed} max={milestones.length} aria-label="Marcos concluídos"/>
          <span>{completed}/{milestones.length}</span>
        </div>}
        {milestones.length ? <div>{milestones.map(milestone => <article className="personal-milestone" key={milestone.id}>
          <span>{milestone.completed_at ? <CheckCircle2 size={18} aria-hidden="true"/> : <Circle size={18} aria-hidden="true"/>}</span>
          <div>
            <strong>{milestone.title}</strong><p>{milestone.acceptance}</p>
            <small>{milestone.completed_at ? 'Concluído em ' + civilDate(milestone.completed_at) : 'Pendente'}</small>
            {!milestone.completed_at && <button type="button" className="button button-secondary" onClick={() => { setReviewError(''); setReviewing(milestone) }}>Concluir marco</button>}
          </div>
        </article>)}</div> : <EmptyState title="Defina a primeira etapa" text="Adicione um marco para acompanhar uma etapa importante."/>}
      </section>
    </div>
    <section className="crm-panel personal-section" aria-labelledby="project-history">
      <div className="personal-row"><h2 id="project-history">Linha do tempo</h2><button className="button button-secondary" onClick={() => setEditor('decision')}>Registrar decisão</button></div>
      {updates.length ? <div>{updates.map(update => <article className="personal-update" key={update.id}>
        <small>{civilDate(update.created_at)} · {update.kind === 'decision' ? 'Decisão' : 'Marco concluído'}</small>
        <h3>{update.summary}</h3>
      </article>)}</div> : <EmptyState title="Nenhum registro no histórico" text="As decisões registradas e os marcos concluídos aparecem aqui."/>}
    </section>

    <div className="crm-toolbar"><button className="button button-danger-ghost" onClick={()=>setDeleting(true)}><Trash2 size={16}/> Excluir projeto</button></div>
    {deleting&&<DeleteProject project={project} onClose={()=>setDeleting(false)} onDeleted={onBack}/>}
    {editor&&<ProjectEntry kind={editor} projectId={id} onClose={()=>{setEditor(null);remote.reload()}}/>}
    {reviewing&&<Modal title="Concluir marco" onClose={()=>{if(!reviewBusy)setReviewing(null)}}><p>Confirme que os critérios de <strong>{reviewing.title}</strong> foram atendidos.</p><p>{reviewing.acceptance}</p>{reviewError&&<p role="alert">{reviewError}</p>}<button className="button button-primary" disabled={reviewBusy} onClick={async()=>{setReviewBusy(true);try{await api.post('/api/v1/personal/projects/'+id+'/milestones/'+reviewing.id+'/complete',{reviewed:true});setReviewing(null);remote.reload()}catch(error){setReviewError(error instanceof Error?error.message:'Não foi possível concluir.')}finally{setReviewBusy(false)}}}>Confirmar conclusão</button></Modal>}
  </div>
}
function DeleteProject({project,onClose,onDeleted}:{project:PersonalProject;onClose:()=>void;onDeleted:()=>void}) {
  const [confirmation,setConfirmation]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  const confirmed=hasProjectDeletionConfirmation(project.name,confirmation)
  async function remove(event:React.FormEvent){event.preventDefault();if(busy||!confirmed)return;setBusy(true);setError('');try{await deleteConfirmedProject(project,confirmation);onDeleted()}catch(error){setError(error instanceof Error?error.message:'Não foi possível excluir o projeto.')}finally{setBusy(false)}}
  return <Modal title="Excluir projeto" description="Esta ação remove permanentemente o projeto e todos os registros vinculados." onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={remove} aria-busy={busy}><p>Para excluir <strong>{project.name}</strong>, digite o nome exatamente como aparece.</p><label>Nome do projeto para confirmar<input required autoFocus autoComplete="off" maxLength={240} value={confirmation} disabled={busy} onChange={event=>setConfirmation(event.target.value)}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-danger-ghost" disabled={busy||!confirmed} aria-busy={busy}><Trash2 size={16}/>{busy?'Excluindo…':'Excluir projeto'}</button></footer></form></Modal>
}
function ProjectState({project}:{project:PersonalProject}) {
  const [form,setForm]=useState({status:project.status,next_step:project.next_step,blockers:project.blockers});const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{await api.patch('/api/v1/personal/projects/'+project.id,form)}catch(error){setError(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
  return <form className="crm-form" onSubmit={save}><label>Situação do projeto<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{Object.entries(STATUSES).map(([key,label])=><option value={key} key={key}>{key === 'done' ? 'Finalizar projeto' : label}</option>)}</select></label><label>Próxima ação<textarea rows={2} value={form.next_step} maxLength={2000} onChange={e=>setForm({...form,next_step:e.target.value})}/></label><label>Bloqueios<textarea rows={2} maxLength={5000} value={form.blockers} onChange={e=>setForm({...form,blockers:e.target.value})}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<button className="button button-primary" disabled={busy}>Salvar contexto</button></form>
}
function ProjectEntry({kind,projectId,onClose}:{kind:'milestone'|'decision';projectId:string;onClose:()=>void}) {
  const [title,setTitle]=useState('');const [body,setBody]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('')
  async function save(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{const path=kind==='milestone'?'milestones':'decisions';const input=kind==='milestone'?{title,acceptance:body}:{summary:body};await api.post('/api/v1/personal/projects/'+projectId+'/'+path,input);onClose()}catch(error){setError(error instanceof Error?error.message:'Não foi possível salvar.')}finally{setBusy(false)}}
  return <Modal title={kind==='milestone'?'Novo marco':'Registrar decisão'} onClose={()=>{if(!busy)onClose()}}><form className="crm-form" onSubmit={save}>{kind==='milestone'&&<label>Título<input required maxLength={240} value={title} onChange={e=>setTitle(e.target.value)}/></label>}<label>{kind==='milestone'?'Como saber que o marco está concluído?':'Decisão e motivo'}<textarea required rows={5} maxLength={50000} value={body} onChange={e=>setBody(e.target.value)}/></label>{error&&<p className="form-error" role="alert">{error}</p>}<footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>{busy?'Salvando…':'Salvar'}</button></footer></form></Modal>
}
