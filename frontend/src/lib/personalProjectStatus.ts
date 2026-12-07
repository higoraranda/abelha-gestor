export const projectStageLabels = {
  planned: 'Planejado',
  active: 'Em andamento',
  paused: 'Pausado',
  done: 'Concluído',
} as const

type LegacyStatus = keyof typeof projectStageLabels
export function projectStageLabel(status: string): string {
  return Object.hasOwn(projectStageLabels,status) ? projectStageLabels[status as LegacyStatus] : 'Situação desconhecida'
}

export const pipelineLabels = {
  backlog:'Fila',
  planning:'Planejamento',
  development:'Execução',
  testing:'Revisão',
  staging:'Preparação da entrega',
  awaiting_approval:'Aguardando aprovação',
  production:'Entregue',
  completed:'Concluído',
} as const
export type ProjectStage = keyof typeof pipelineLabels
export const pipelineStages = Object.keys(pipelineLabels) as ProjectStage[]
