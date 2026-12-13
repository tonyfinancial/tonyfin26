import { FormEvent, useState } from 'react'
import { Navigate } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import '../portal-login.css'

export default function PortalLogin({user}:{user:User|null}) {
  const [mode,setMode]=useState<'login'|'signup'>('login'), [email,setEmail]=useState(''), [password,setPassword]=useState(''), [name,setName]=useState('')
  const [message,setMessage]=useState(''), [error,setError]=useState(''), [loading,setLoading]=useState(false)
  if(user)return <Navigate to="/portal" replace/>
  const submit=async(e:FormEvent)=>{e.preventDefault();if(!supabase)return;setLoading(true);setError('');setMessage('');if(mode==='login'){const result=await supabase.auth.signInWithPassword({email,password});if(result.error)setError(result.error.message)}else{const result=await supabase.auth.signUp({email,password,options:{data:{full_name:name},emailRedirectTo:`${location.origin}/portal`}});if(result.error)setError(result.error.message);else setMessage('Revisa tu correo para confirmar la cuenta. Después podrás iniciar sesión.')}setLoading(false)}
  return <main className="portal-auth"><section><div className="portal-auth-brand">TONY <b>FINANCIAL</b><small>Portal de clientes</small></div><h1>Tu financiamiento, siempre a la mano.</h1><p>Consulta tu saldo, revisa pagos y envía comprobantes de depósito.</p><a href="/instalar" style={{color:'#a2edc9'}}>Instalar Tony Financial en mi teléfono</a></section><form onSubmit={submit}><span className="eyebrow">ACCESO DE CLIENTES</span><h2>{mode==='login'?'Iniciar sesión':'Crear mi acceso'}</h2>{mode==='signup'&&<label>Nombre completo<input value={name} onChange={e=>setName(e.target.value)} required/></label>}<label>Correo electrónico<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Contraseña<input type="password" minLength={8} value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<p className="error-box">{error}</p>}{message&&<p className="message">{message}</p>}<button disabled={loading}>{loading?'Procesando…':mode==='login'?'Ingresar':'Crear acceso'}</button><a href="/recuperar">Olvidé mi contraseña</a><button type="button" className="auth-switch" onClick={()=>{setMode(mode==='login'?'signup':'login');setError('');setMessage('')}}>{mode==='login'?'¿Primera vez? Crea tu acceso':'Ya tengo acceso'}</button><p><a href="/privacidad">Privacidad</a> · <a href="/soporte">Soporte</a> · <a href="/eliminar-cuenta">Eliminar cuenta</a></p></form></main>
}
