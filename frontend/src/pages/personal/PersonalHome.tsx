import { useEffect } from 'react'
import { ArrowUpRight, CreditCard, GitBranch } from 'lucide-react'
import { useRemote } from '@/hooks/useRemote'
import type { AppView } from '@/lib/navigation'
import type { PersonalProject, PersonalNotice } from '@/types/personal'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/DataState'

interface Props {
  onOpen: (view: AppView,id?: string) => void
  beta?: boolean
  canProjects?: boolean
  canFinance?: boolean
  canSubscriptions?: boolean
}

export default function PersonalHome({onOpen,beta=false,canProjects=true,canFinance=true,canSubscriptions=true}:Props) {
  const canSeeNotices=canFinance||canSubscriptions
  const projects=useRemote<PersonalProject[]>(canProjects?'/api/v1/personal/projects':null)
  const notices=useRemote<PersonalNotice[]>(canSeeNotices?'/api/v1/personal/notifications':null)
  const reminder=useRemote<{due:boolean}>(canFinance?'/api/v1/personal/finance/reminder':null)
  const reloadReminder=reminder.reload, reloadNotices=notices.reload
  useEffect(()=>{
    const refresh=()=>{
      if(document.hidden||!navigator.onLine)return
      if(canFinance)reloadReminder()
      if(canSeeNotices)reloadNotices()
    }
    const timer=window.setInterval(refresh,60000)
    window.addEventListener('focus',refresh)
    return ()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh)}
  },[canFinance,canSeeNotices,reloadReminder,reloadNotices])
  const pending=notices.data?.filter(notice=>!notice.read_at).slice(0,5)

  return <div className="module-page">
    <header className="page-heading"><div>
      <p className="eyebrow">ABELHA PERSONAL / MEU DIA</p>
      <h1>Espaço para a sua vida.</h1>
      {!beta&&<p className="page-subtitle">Uma leitura da fatura, um passo no projeto e menos coisas para guardar na cabeça.</p>}
    </div></header>
    {reminder.data?.due&&<section className="personal-morning">
      <div><CreditCard size={28}/><h2>Seu pequeno ritual da manhã.</h2><p>Registre o valor atual da fatura e acompanhe a variação entre registros.</p></div>
      <button className="button button-primary" onClick={()=>onOpen('personal-finance')}>Registrar fatura <ArrowUpRight size={17}/></button>
    </section>}
    <div className="personal-grid">
      {canProjects&&<section className="crm-panel personal-section">
        <div className="personal-row"><h2>Onde você parou</h2><GitBranch size={20}/></div>
        {projects.loading?<LoadingState/>:projects.error?<ErrorState message={projects.error} retry={projects.reload}/>:!projects.data?.length?
          <EmptyState title="Traga seus projetos para cá" text="Cadastre um projeto, defina os marcos e preserve a próxima ação.">
            <button className="button button-secondary" onClick={()=>onOpen('personal-projects')}>Meus projetos</button>
          </EmptyState>:projects.data.slice(0,5).map(project=><article className="personal-update" key={project.id}>
            <button className="text-button" onClick={()=>onOpen('personal-projects',project.id)}><h3>{project.name}</h3></button>
            <p>{project.next_step||'Defina a próxima ação.'}</p>{project.blockers&&<small>Bloqueio: {project.blockers}</small>}
          </article>)}
      </section>}
      {canSeeNotices&&<section className="crm-panel personal-section">
        <h2>Para sua atenção</h2>
        {notices.loading?<LoadingState/>:notices.error?<ErrorState message={notices.error} retry={notices.reload}/>:!pending?.length?
          <EmptyState title="Nenhum aviso pendente" text="Os avisos aparecem a partir dos seus registros."/>:
          pending.map(notice=><article className="personal-update" key={notice.id}><strong>{notice.title}</strong><p>{notice.detail}</p></article>)}
        <div className="crm-toolbar">
          {canSubscriptions&&<button className="button button-secondary" onClick={()=>onOpen('personal-subscriptions')}>Contas e assinaturas</button>}
          {!beta&&<button className="button button-secondary" onClick={()=>onOpen('personal-review')}>Revisão semanal</button>}
        </div>
      </section>}
    </div>
  </div>
}
