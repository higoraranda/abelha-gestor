import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { money } from '@/types/crm'

export function FinanceMetric({ icon: Icon, label, value, note, primary }: {
  icon: LucideIcon
  label: string
  value: number
  note?: string
  primary?: boolean
}) {
  return <div className="personal-ledger-metric" data-primary={primary || undefined}>
    <dt><span className="personal-ledger-icon" aria-hidden="true"><Icon size={18}/></span>{label}</dt>
    <dd>{money(Number(value))}{note && <small>{note}</small>}</dd>
  </div>
}

export function FinanceEmpty({ icon: Icon, title, children, action }: {
  icon: LucideIcon
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return <div className="personal-ledger-empty">
    <span className="personal-ledger-icon"><Icon size={19} aria-hidden="true"/></span>
    <div><strong>{title}</strong>{children && <p>{children}</p>}</div>
    {action}
  </div>
}
