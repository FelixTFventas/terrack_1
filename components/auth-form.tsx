'use client';
import {useState,type FormEvent} from 'react';
import {useSearchParams,useRouter} from 'next/navigation';
import Link from 'next/link';
import {ArrowUpRight,LockKeyhole,Tractor} from 'lucide-react';
import {BrandLogo} from './brand-logo';
import {Button,Field,Input} from './fleet-ui';
import {createClient} from '@/lib/supabase/client';
import {lockVaults} from '@/lib/offline';

type Mode='login'|'signup'|'reset'|'update';
export function AuthForm(){
 const query=useSearchParams();
 const router=useRouter();
 const [mode,setMode]=useState<Mode>(()=>query.get('mode')==='update'?'update':'login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(()=>query.has('error')?'El enlace venció o no es válido. Solicita uno nuevo.':''),[notice,setNotice]=useState('');
 function change(next:Mode){setMode(next);setError('');setNotice('');setPassword('');}
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError('');setNotice('');
  try{
   const supabase=createClient();
   const origin=window.location.origin;
   if(mode==='login'){
    const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
    if(error)throw new Error('No se pudo iniciar sesión. Revisa tu correo, contraseña y confirmación del correo.');
    lockVaults();router.replace('/');router.refresh();return;
   }
   if(mode==='signup'){
    const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{
     data:{full_name:name.trim()},emailRedirectTo:origin+'/auth/callback',
    }});
    if(error)throw new Error('No se pudo crear la cuenta. Revisa los datos e inténtalo más tarde.');
    if(data.session){router.replace('/');router.refresh();return;}
    setNotice('Revisa tu correo y confirma tu cuenta. Después podrás iniciar sesión y crear tu empresa.');
   }else if(mode==='reset'){
    const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:origin+'/auth/callback?next=/login%3Fmode=update'});
    if(error)throw new Error('No se pudo solicitar el enlace. Inténtalo más tarde.');
    setNotice('Si el correo tiene una cuenta, recibirás un enlace para cambiar la contraseña.');
   }else{
    const {data}=await supabase.auth.getUser();
    if(!data.user)throw new Error('Abre primero el enlace de recuperación de tu correo.');
    const {error}=await supabase.auth.updateUser({password});
    if(error)throw new Error('No se pudo cambiar la contraseña. Usa una contraseña nueva de al menos 12 caracteres.');
    await supabase.auth.signOut();lockVaults();change('login');setNotice('Contraseña actualizada. Inicia sesión con tu nueva contraseña.');
   }
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <main className="access-shell"><section className="access-intro">
  <div className="access-brand" aria-label="Terrack"><BrandLogo/></div>
  <span className="eyebrow">CADA MÁQUINA CUENTA</span><h1>Del campo.<br/>A tu control.</h1>
  <p>Una cuenta para tu equipo. Un espacio privado para cada empresa. Tu operación siempre contigo.</p>
  <div className="access-mark"><Tractor size={100}/><span>MAQUINARIA · EQUIPO · OPERACIÓN</span></div>
 </section><section className="access-panel">
  <span className="field-kicker"><LockKeyhole size={18}/> ACCESO SEGURO</span>
  <h2>{mode==='signup'?'Empieza con Terrack':mode==='reset'?'Recupera tu acceso':mode==='update'?'Nueva contraseña':'Bienvenido de vuelta'}</h2>
  <p className="muted">{mode==='signup'?'Crea tu cuenta; después podrás crear una empresa o acceder a una invitación.':mode==='reset'?'Te enviaremos un enlace a tu correo.':'Tu empresa y sus datos, en un espacio privado.'}</p>
  {error&&<div className="notice notice-warning" role="alert">{error}</div>}
  {notice&&<div className="notice" role="status">{notice}</div>}
  <form onSubmit={submit}>
   {mode==='signup'&&<Field label="Nombre completo"><Input name="name" autoComplete="name" required minLength={2} maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></Field>}
   {mode!=='update'&&<Field label="Correo electrónico"><Input name="email" type="email" autoComplete="email" required maxLength={200} value={email} onChange={e=>setEmail(e.target.value)} placeholder="tu@empresa.com"/></Field>}
   {mode!=='reset'&&<Field label="Contraseña" hint={mode!=='login'?'Usa al menos 12 caracteres.':undefined}><Input name="password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='login'?1:12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></Field>}
   <Button variant="primary" type="submit" loading={busy}>{mode==='signup'?'Crear cuenta':mode==='reset'?'Enviar enlace':mode==='update'?'Guardar contraseña':'Iniciar sesión'}<ArrowUpRight size={17}/></Button>
  </form>
  {mode==='login'?<div className="auth-options"><button className="text-button" onClick={()=>change('signup')}>Crear una cuenta</button><button className="text-button" onClick={()=>change('reset')}>Olvidé mi contraseña</button></div>:<button className="text-button" onClick={()=>change('login')}>Volver a iniciar sesión</button>}
  <Link className="text-button" href="/" prefetch={false}>Volver a Terrack / acceso sin conexión</Link>
 </section></main>;
}
