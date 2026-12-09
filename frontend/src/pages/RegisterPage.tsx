import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, CircleAlert, LoaderCircle, MailCheck, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { login, logout } from '@/lib/auth'
import { useAuthStore } from '@/store/auth'
import { personalAccess } from '@/lib/personalAccess'
import AuthLayout from './AuthLayout'
import PasswordField from './PasswordField'
import './RegisterPage.css'

type RegisterConfig={otpRequired:boolean}
type RegisterResult={created:true;emailVerified:boolean}
type Challenge={challengeId:string;retryAfterSeconds:number}
type Details={name:string;email:string;password:string}
const register='/api/v1/account/register'
const cleanCode=(value:string)=>value.replace(/[^0-9]/g,'').slice(0,6)

export default function RegisterPage() {
  const [link,setLink]=useState(()=>({hash:window.location.hash,revision:0}))
  useEffect(()=>{
    const readLink=()=>setLink(previous=>({hash:window.location.hash,revision:previous.revision+1}))
    window.addEventListener('hashchange',readLink)
    return ()=>window.removeEventListener('hashchange',readLink)
  },[])
  return <RegisterForm key={link.revision} hash={link.hash}/>
}

function RegisterForm({hash}:{hash:string}) {
  const token=new URLSearchParams(hash.slice(1)).get('convite') ?? ''
  const ready=/^[\w-]{43}$/.test(token)&&!personalAccess
  const [config,setConfig]=useState<RegisterConfig|null>(null)
  const [configError,setConfigError]=useState(false)
  const [configAttempt,setConfigAttempt]=useState(0)
  const [details,setDetails]=useState<Details>({name:'',email:'',password:''})
  const [challenge,setChallenge]=useState<Challenge|null>(null)
  const [code,setCode]=useState('')
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState('')
  const [created,setCreated]=useState<RegisterResult|null>(null)
  const [retryAt,setRetryAt]=useState(0)
  const [seconds,setSeconds]=useState(0)
  const codeInput=useRef<HTMLInputElement>(null)
  const successHeading=useRef<HTMLHeadingElement>(null)
  const pending=useRef(false)
  const navigate=useNavigate()
  const setAuth=useAuthStore(state=>state.setAuth)

  useLayoutEffect(()=>{
    if(window.location.hash)window.history.replaceState(window.history.state,'',window.location.pathname)
  },[])
  useEffect(()=>{
    if(!ready)return
    const controller=new AbortController()
    void api.get<RegisterConfig>(register+'/config',controller.signal)
      .then(result=>{
        if(typeof result?.otpRequired!=='boolean')throw new Error('Configuração inválida.')
        if(!controller.signal.aborted)setConfig(result)
      })
      .catch(()=>{if(!controller.signal.aborted)setConfigError(true)})
    return ()=>controller.abort()
  },[ready,configAttempt])
  useEffect(()=>{
    if(!retryAt)return
    const tick=()=>setSeconds(Math.max(0,Math.ceil((retryAt-Date.now())/1000)))
    tick()
    const interval=window.setInterval(tick,1000)
    return ()=>window.clearInterval(interval)
  },[retryAt])
  useEffect(()=>{if(challenge&&!created)codeInput.current?.focus();if(created)successHeading.current?.focus()},[challenge,created])

  async function run(action:string,callback:()=>Promise<void>){
    if(pending.current)return
    pending.current=true;setBusy(action);setError('');setNotice('')
    try{await callback()}
    catch(failure){setError(failure instanceof Error?failure.message:'Não foi possível concluir. Tente novamente.')}
    finally{pending.current=false;setBusy('')}
  }
  function sendCode(){
    void run('sending',async()=>{
      if(new TextEncoder().encode(details.password).length>72)throw new Error('Escolha uma senha de até 72 bytes.')
      const result=await api.post<Challenge>(register+'/code',{token,email:details.email.trim()})
      setChallenge(result);setCode('');setSeconds(result.retryAfterSeconds);setRetryAt(Date.now()+result.retryAfterSeconds*1000)
      setNotice('Código solicitado. Confira também o spam caso não encontre.')
    })
  }
  function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!config||created)return
    if(!config.otpRequired){
      void run('creating',async()=>{
        if(new TextEncoder().encode(details.password).length>72)throw new Error('Escolha uma senha de até 72 bytes.')
        setCreated(await api.post<RegisterResult>(register,{...details,token}))
      })
      return
    }
    if(!challenge){sendCode();return}
    if(code.length!==6)return
    void run('confirming',async()=>{
      setCreated(await api.post<RegisterResult>(register,{...details,token,challengeId:challenge.challengeId,code}))
    })
  }
  function enter(){
    void run('entering',async()=>{
      await logout()
      const result=await login(details.email.trim(),details.password)
      if(result.user.role!=='member' || result.user.email.toLowerCase()!==details.email.trim().toLowerCase()) throw new Error('Entre novamente com o e-mail e a senha que você cadastrou.')
      setAuth(result.user);setDetails({name:'',email:'',password:''});navigate('/',{replace:true})
    })
  }

  const otpRequired=config?.otpRequired===true
  const title=created?(created.emailVerified?'E-mail confirmado':'Conta criada'):challenge?'Confirme seu e-mail':'Crie sua conta'
  return <AuthLayout>
      <form className="login-form signup-card" onSubmit={submit} aria-busy={!!busy}>
        <span className={'login-lock'+(created?' login-lock--success':'')} aria-hidden="true">{created?<Check size={19} strokeWidth={1.8}/>:challenge?<ShieldCheck size={19} strokeWidth={1.8}/>:<MailCheck size={19} strokeWidth={1.8}/>}</span>
        <div>
          {ready && otpRequired && !created && <p className="eyebrow">{challenge?'Etapa 2 de 2 · Verificação':'Etapa 1 de 2 · Convite'}</p>}
          <h1 tabIndex={-1} ref={successHeading}>{title}</h1>
          <p className="login-helper">{created?'Sua conta está pronta para usar.':challenge?<>Digite o código de 6 dígitos enviado para <strong>{details.email}</strong>. Ele vale por até 10 minutos.</>:'Use o e-mail para o qual seu convite foi gerado.'}</p>
        </div>
        {!ready?<p className="login-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{personalAccess?'O cadastro exige o modo local com login habilitado.':'Abra o link completo do convite para se cadastrar.'}</p>:!config?
          configError?<div className="register-fields">
            <p className="login-error" role="alert">Não foi possível consultar o cadastro. Tente novamente.</p>
            <button type="button" className="button button-secondary" onClick={()=>{setConfigError(false);setConfigAttempt(previous=>previous+1)}}>Tentar novamente</button>
          </div>:<p className="login-helper" role="status">Carregando cadastro…</p>
        :!challenge&&!created?
          <fieldset disabled={!!busy} className="register-fields">
            <label className="login-field"><span>Nome</span><input name="name" autoComplete="name" required maxLength={100} value={details.name} onChange={e=>setDetails({...details,name:e.target.value})}/></label>
            <label className="login-field"><span>E-mail do convite</span><input name="email" type="email" autoComplete="email" required maxLength={255} value={details.email} onChange={e=>setDetails({...details,email:e.target.value})}/></label>
            <PasswordField label="Senha" name="password" autoComplete="new-password" minLength={12} maxLength={72} aria-describedby="register-password" required value={details.password} onChange={e=>setDetails({...details,password:e.target.value})}/>
            <p className="login-field-hint" id="register-password">Use pelo menos 12 caracteres.</p>
            <button className="button button-primary login-submit" type="submit" aria-busy={!!busy}>{busy ? <><LoaderCircle className="login-spinner" size={17} aria-hidden="true" /> {otpRequired?'Solicitando…':'Criando conta…'}</> : <>{otpRequired?'Enviar código':'Criar conta'} <ArrowRight size={17} aria-hidden="true" /></>}</button>
          </fieldset>:
          <div className="register-fields">
            {(created?.emailVerified??otpRequired)&&<label className={'signup-otp'+(created?' signup-otp--success':'')+(error&&!created?' signup-otp--error':'')}>
              <span className="signup-label">Código de verificação</span>
              <span className="signup-otp-field">
                <span className="signup-otp-boxes" aria-hidden="true">{Array.from({length:6},(_,i)=><span key={i} className={!created&&i===Math.min(code.length,5)?'signup-otp-next':''} style={{animationDelay:(i*55)+'ms'}}>{code[i]||'·'}</span>)}</span>
                <input ref={codeInput} name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" aria-describedby={error&&!created?'signup-error':undefined} aria-invalid={!!error&&!created} value={code}
                  readOnly={!!created||!!busy} onChange={event=>setCode(cleanCode(event.target.value))}
                  onPaste={event=>{if(!created&&!busy){event.preventDefault();setCode(cleanCode(event.clipboardData.getData('text')))}}}/>
              </span>
            </label>}
            {created?<button type="button" onClick={enter} className="button button-primary login-submit" disabled={!!busy} aria-busy={busy === 'entering'}>{busy ? <><LoaderCircle className="login-spinner" size={17} aria-hidden="true" /> Entrando…</> : <>Entrar no Abelha <ArrowRight size={17} aria-hidden="true" /></>}</button>:
              <><button type="submit" disabled={code.length!==6||!!busy} className="button button-primary login-submit" aria-busy={busy === 'confirming'}>{busy === 'confirming' ? <><LoaderCircle className="login-spinner" size={17} aria-hidden="true" /> Confirmando…</> : <>Confirmar e criar conta <ArrowRight size={17} aria-hidden="true" /></>}</button>
              <div className="signup-links">
                <button type="button" className="text-button" disabled={seconds>0||!!busy} onClick={sendCode}>{busy === 'sending' ? 'Reenviando…' : seconds > 0 ? 'Reenviar em ' + seconds + ' s' : 'Reenviar código'}</button>
                <button type="button" className="text-button" disabled={!!busy} onClick={()=>{setChallenge(null);setCode('');setError('');setNotice('')}}>Corrigir e-mail</button>
              </div></>}
          </div>}
        {notice&&<p className="signup-notice" role="status"><MailCheck size={17} aria-hidden="true" />{notice}</p>}
        {created&&<p className="signup-notice signup-notice--success" role="status"><Check size={17} aria-hidden="true" />{created.emailVerified?'Código validado. Conta criada com sucesso.':'Conta criada com sucesso.'}</p>}
        {error&&<p id="signup-error" className="login-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{error}</p>}
        <Link className="text-button login-text-link" to="/login">{created?'Ir para o login':'Já tenho conta'}</Link>
      </form>
  </AuthLayout>
}
