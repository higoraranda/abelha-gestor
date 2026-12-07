import { pipelineLabels, pipelineStages } from '@/lib/personalProjectStatus'
import type { PersonalProject } from '@/types/personal'

export default function ProjectRoadmap({project}:{project:PersonalProject}) {
  return <section className="crm-panel personal-section project-roadmap" aria-labelledby="project-roadmap-title">
    <h2 id="project-roadmap-title">Etapas do projeto</h2>
    {!project.pipeline_stage&&<p className="page-subtitle">Escolha uma etapa no quadro de projetos.</p>}
    <ol className="project-roadmap-stages" aria-label="Etapas possíveis">
      {pipelineStages.map(stage=><li className="status-pill" aria-current={project.pipeline_stage===stage?'step':undefined} key={stage}>{pipelineLabels[stage]}</li>)}
    </ol>
  </section>
}
