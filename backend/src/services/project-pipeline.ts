import { InputError } from './personal'

const stages={
  backlog:'Backlog',planning:'Planejamento',development:'Desenvolvimento',testing:'Testes',
  staging:'Homologação',awaiting_approval:'Aguardando aprovação',production:'Produção',completed:'Concluído',
} as const
export type PipelineStage=keyof typeof stages
export function pipelineStage(value:unknown):PipelineStage {
  if(typeof value!=='string'||!Object.hasOwn(stages,value)) throw new InputError('Etapa do projeto inválida.')
  return value as PipelineStage
}
export function stageLabel(value:PipelineStage|null):string {
  return value===null?'Sem etapa definida':stages[value]
}
export function pipelineMove(value:unknown) {
  if(!value||typeof value!=='object'||Array.isArray(value))throw new InputError('Informe a etapa e a versão atual do cartão.')
  const body=value as Record<string,unknown>
  if(Object.keys(body).length!==2||!Object.hasOwn(body,'stage')||!Object.hasOwn(body,'expected_stage'))throw new InputError('Informe a etapa e a versão atual do cartão.')
  return {stage:pipelineStage(body.stage),expected:body.expected_stage===null?null:pipelineStage(body.expected_stage)}
}
