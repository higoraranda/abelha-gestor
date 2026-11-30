import { Check, LockKeyhole } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { commercialFeatures, type SaasAccess } from '@/lib/saas'

const features = [
  ['calculator', 'Calculadora avançada', 'Monte orçamentos com preços, serviços opcionais e condições de pagamento.'],
  ['proposals', 'Propostas interativas', 'Publique uma apresentação comercial com registro de decisões.'],
  ['contracts', 'Contratos', 'Registre ciência e formalize contratos após o aceite.'],
  ['conversion', 'Conversão em projeto', 'Gere projetos e tarefas a partir do escopo contratado.'],
  ['prompts', 'Geração de prompts', 'Gere e revise prompts para executar o planejamento.'],
] as const

export default function AccountPlan({ access, onClose }: { access: SaasAccess; onClose: () => void }) {
  return <Modal title="Meu plano" description={`${access.plan.name} · ${access.plan.billingExempt ? 'Conta isenta de cobrança de assinatura' : 'Plano da organização'}`} onClose={onClose}>
    <ul className="personal-stack" aria-label="Recursos premium">
      {features.map(([id, label, description]) => {
        const feature = access.features?.[commercialFeatures[id]]
        const allowed = feature?.allowed === true
        return <li className="personal-update" key={id}>
          <div className="personal-row"><strong>{label}</strong><span className="plan-access-label">
            {allowed ? <Check size={14} aria-hidden="true"/> : <LockKeyhole size={14} aria-hidden="true"/>}
            {allowed ? 'Disponível' : feature?.available === false && feature.source === 'unavailable' ? 'Temporariamente indisponível' : 'Premium · Indisponível'}
          </span></div>
          <p className="page-subtitle">{description}</p>
        </li>
      })}
    </ul>
  </Modal>
}
