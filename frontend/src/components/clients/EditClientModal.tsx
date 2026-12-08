import { useRef, useState, type FormEvent } from 'react'
import Modal from '@/components/ui/Modal'
import { api } from '@/lib/api'
import type { Client } from '@/types'

export default function EditClientModal({ client, onClose }: { client: Client; onClose: () => void }) {
  const [form, setForm] = useState({
    name: client.name || '', email: client.email || '', whatsapp: client.whatsapp || '', notes: client.notes || '',
  })
  const submitting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    const name = form.name.trim()
    if (!name) {
      setError('Informe o nome do contato.')
      return
    }
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await api.patch('/api/v1/clients/' + encodeURIComponent(client.id), {
        name,
        email: form.email.trim() || null,
        whatsapp: form.whatsapp.trim() || null,
        notes: form.notes.trim() || null,
      })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível salvar as alterações.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return <Modal title="Editar cadastro" onClose={() => { if (!submitting.current) onClose() }}>
    <form className="crm-form" onSubmit={save}>
      <label>Nome<input autoFocus required maxLength={255} value={form.name}
        onChange={event => setForm({ ...form, name: event.target.value })} /></label>
      <div className="crm-form-grid">
        <label>E-mail<input type="email" value={form.email}
          onChange={event => setForm({ ...form, email: event.target.value })} /></label>
        <label>WhatsApp<input type="tel" value={form.whatsapp}
          onChange={event => setForm({ ...form, whatsapp: event.target.value })} /></label>
      </div>
      <label>Observações do cadastro<textarea rows={4} value={form.notes}
        onChange={event => setForm({ ...form, notes: event.target.value })} /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      <footer>
        <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar alterações'}</button>
      </footer>
    </form>
  </Modal>
}

