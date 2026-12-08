import { useState } from 'react'
import { ArrowRight, CircleAlert, LoaderCircle, LockKeyhole } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { login } from '@/lib/auth'
import { useAuthStore } from '@/store/auth'
import AuthLayout from './AuthLayout'
import PasswordField from './PasswordField'

export default function LoginPage({ onSignIn }: { onSignIn: () => void }) {
  const navigate = useNavigate()
  const setAuth = useAuthStore((state) => state.setAuth)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const result = await login(email.trim(), password)
      setAuth(result.user)
      navigate('/', { replace: true })
      onSignIn()
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Não foi possível entrar')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout>
      <form className="login-form" onSubmit={handleSubmit}>
        <span className="login-lock"><LockKeyhole size={19} strokeWidth={1.8} aria-hidden="true" /></span>
        <div>
          <h1>Entre no Abelha</h1>
          <p className="login-helper">Use o e-mail e a senha da sua conta.</p>
        </div>

        <label className="login-field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="seu@email.com"
            required
            autoFocus
          />
        </label>

        <div className="login-password-group">
          <PasswordField
            label="Senha"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Digite sua senha"
            required
          />
          <Link to="/redefinir-senha" className="login-text-link">Esqueci minha senha</Link>
        </div>

        {error ? <p className="login-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p> : null}

        <button type="submit" className="button button-primary login-submit" disabled={loading} aria-busy={loading}>
          {loading ? <LoaderCircle className="login-spinner" size={17} aria-hidden="true" /> : null}
          {loading ? 'Entrando...' : 'Entrar'}
          {!loading ? <ArrowRight size={17} aria-hidden="true" /> : null}
        </button>
      </form>
    </AuthLayout>
  )
}
