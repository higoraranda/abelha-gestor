import { AlertCircle, Inbox, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
export function LoadingState() { return <div className="data-state" role="status"><LoaderCircle className="spin" size={24} aria-hidden="true" /><p>Carregando seus dados…</p></div> }
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) { return <div className="data-state error-state" role="alert"><AlertCircle size={25} aria-hidden="true" /><strong>Não foi possível consultar os dados</strong><p>{message}</p>{retry && <button className="button button-secondary" onClick={retry}>Tentar novamente</button>}</div> }
export function EmptyState({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="data-state data-state-empty">
      <span className="empty-orbit" aria-hidden="true"><Inbox size={18} /></span>
      <div><h3>{title}</h3><p>{text}</p></div>
      {children && <div data-empty-action>{children}</div>}
    </div>
  )
}
