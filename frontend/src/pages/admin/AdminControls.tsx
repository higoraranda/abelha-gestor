import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { api } from '@/lib/api'
import { adminPath, count, type AdminPageResult } from '@/lib/platformAdmin'
import Modal from '@/components/ui/Modal'
import PasswordField from '../PasswordField'

export function StateLabel({ active, children }: { active: boolean; children?: ReactNode }) {
  return <span className={`admin-state${active ? ' admin-state-active' : ''}`}>
    {children ?? (active ? 'Ativo' : 'Suspenso')}
  </span>
}

export function SearchField({ label, value, onChange, onCommit }: { label: string; value: string; onChange: (value: string) => void; onCommit: (value: string) => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const composition = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  function change(next: string) {
    onChange(next)
    window.clearTimeout(timer.current)
    if (!composition.current) timer.current = window.setTimeout(() => onCommit(next.trim()), 300)
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (composition.current) return
    window.clearTimeout(timer.current)
    onCommit(value.trim())
  }
  function clear() {
    window.clearTimeout(timer.current)
    onChange('')
    onCommit('')
    input.current?.focus()
  }

  return <form className="admin-search" role="search" onSubmit={submit}>
    <label className="login-field" htmlFor={id}><span>{label}</span>
      <Search className="admin-search-icon" size={16} aria-hidden="true"/>
      <input ref={input} id={id} type="search" maxLength={100} value={value}
        onCompositionStart={() => { composition.current = true; window.clearTimeout(timer.current) }}
        onCompositionEnd={event => { composition.current = false; change(event.currentTarget.value) }}
        onChange={event => change(event.target.value)} />
    </label>
    {value && <button className="icon-button admin-search-clear" type="button" onClick={clear} aria-label="Limpar busca"><X size={17} aria-hidden="true" /></button>}
  </form>
}

export function Pagination({ data, onPage, loading = false }: { data: AdminPageResult<unknown>; onPage: (page: number) => void; loading?: boolean }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
  return <nav className="admin-pagination" aria-label="Paginação dos resultados">
    <span role="status">{count.format(data.total)} {data.total === 1 ? 'resultado' : 'resultados'} · Página {data.page} de {pages}</span>
    <div className="admin-actions">
      <button type="button" className="button button-secondary" disabled={data.page <= 1 || loading} onClick={() => onPage(data.page - 1)}>
        <ChevronLeft size={16} aria-hidden="true"/> Anterior
      </button>
      <button type="button" className="button button-secondary" disabled={data.page >= pages || loading} onClick={() => onPage(data.page + 1)}>
        Próxima <ChevronRight size={16} aria-hidden="true"/>
      </button>
    </div>
  </nav>
}

export type AdminMutation = {
  title: string; description: string; path: string; submitLabel: string; dangerous?: boolean;
  fields?: ReactNode; payload: (fields: FormData) => Record<string, unknown>;
}

export function MutationDialog({ mutation, onClose, onSuccess }: { mutation: AdminMutation; onClose: () => void; onSuccess: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const id = useId()
  const flight = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!confirmed || flight.current) return
    const form = new FormData(event.currentTarget)
    const reason = String(form.get('reason') ?? '').trim()
    if (reason.length < 5) { setError('Informe um motivo com pelo menos 5 caracteres.'); return }
    flight.current = true
    setBusy(true)
    setError('')
    try {
      await api.patch(`${adminPath}${mutation.path}`, { ...mutation.payload(form), reason, confirmed: true, currentPassword: password })
      onSuccess('Alteração registrada na auditoria.')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'A alteração não pôde ser concluída.')
    } finally {
      setPassword('')
      flight.current = false
      setBusy(false)
    }
  }

  return <Modal title={mutation.title} description={mutation.description} onClose={() => { if (!busy) onClose() }}>
    <form className="crm-form" onSubmit={submit} aria-busy={busy}>
      <fieldset className="admin-mutation-fields" disabled={busy}>
        <legend className="sr-only">Detalhes da alteração</legend>
        {mutation.fields}
        <label><span>Motivo da alteração</span><input name="reason" required minLength={5} maxLength={500} autoComplete="off" aria-describedby={id}/></label>
        <p id={id} className="admin-muted">O motivo ficará no histórico administrativo. Use apenas a justificativa operacional.</p>
        <PasswordField label="Senha atual" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password" required />
        <label className="admin-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} required/> <span>Confirmo esta alteração.</span></label>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer><button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className={`button ${mutation.dangerous ? 'button-danger-ghost' : 'button-primary'}`} disabled={busy || !confirmed || !password}>
          {busy ? 'Registrando…' : mutation.submitLabel}
        </button></footer>
    </form>
  </Modal>
}
