import type { ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import ThemeToggle from '@/components/ui/ThemeToggle'
import './AuthLayout.css'

export default function AuthLayout({children}: {children: ReactNode}) {
  return (
    <main className="login-page auth-layout">
      <section className="login-intro" aria-label="Apresentação do Abelha">
        <div className="flex items-center justify-between gap-3">
          <div className="login-brand"><img className="brand-mark" src="/bee-mark.png" alt="" /><strong>abelha</strong></div>
          <ThemeToggle />
        </div>
        <div className="login-intro-copy">
          <p className="login-intro-title">Seu trabalho, em um só lugar.</p>
          <p>Organize seus clientes, acompanhe oportunidades e mantenha as finanças pessoais em um espaço separado.</p>
        </div>
        <p className="login-intro-note"><ShieldCheck size={18} aria-hidden="true" /> Acesso por convite</p>
      </section>

      <section className="login-form-side">
        {children}
      </section>
    </main>
  )
}
