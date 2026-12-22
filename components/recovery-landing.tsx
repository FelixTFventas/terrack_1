'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {createClient as createAuthClient} from '@supabase/supabase-js';
import {createClient} from '@/lib/supabase/client';
import {supabaseConfig} from '@/lib/supabase/config';
/** Consumes the standard Supabase implicit recovery redirect via its SDK, then
 * persists the verified recipient session through the normal SSR cookie client.
 * No token or link is exposed to support staff or stored by the platform.
 */
export function RecoveryLanding(){
 const [error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  async function recover(){
   try{
    if(!window.location.hash.includes('access_token='))throw new Error('El enlace venció o no es válido. Solicita otro enlace de recuperación.');
    const {url,key}=supabaseConfig();
    const auth=createAuthClient(url,key,{auth:{flowType:'implicit',persistSession:false,autoRefreshToken:false,detectSessionInUrl:true}});
    const {data,error}=await auth.auth.getSession();
    if(error||!data.session)throw new Error('El enlace de recuperación no es válido.');
    const verified=await auth.auth.getUser();
    if(verified.error||!verified.data.user)throw new Error('No se pudo verificar el enlace.');
    const persisted=await createClient().auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
    if(persisted.error)throw new Error('No se pudo preparar el cambio de contraseña.');
    if(active)window.location.replace('/login?mode=update');
   }catch(e){window.history.replaceState(null,'','/auth/recovery');if(active)setError((e as Error).message);}
  }
  // One initialization, even under development StrictMode.
  Promise.resolve().then(()=>{if(active)return recover();});
  return()=>{active=false;};
 },[]);
 return <main className="access-panel"><h1>Recuperar acceso</h1>{error?<><p role="alert">{error}</p><Link href="/login" prefetch={false}>Volver al inicio de sesión</Link></>:<p role="status">Verificando el enlace de Supabase…</p>}</main>;
}
