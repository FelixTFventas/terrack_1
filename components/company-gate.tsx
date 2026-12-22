'use client';
import { useEffect,useState,type ReactNode } from 'react';
import { Building2,ArrowUpRight,LockKeyhole,WifiOff,Tractor } from 'lucide-react';
import { Button,Input,Field } from './fleet-ui';
import { listVaults,unlockVault,lockVaults,type VaultInfo } from '@/lib/offline';
import type { AppData,Company } from '@/lib/domain';
import {APP_NAME} from '@/lib/brand';
import {BrandLogo} from './brand-logo';
import {useRouter} from 'next/navigation';
import Link from 'next/link';

export type CompanySession={companyId:string;ownerId:string;initialData?:AppData};
export function CompanyGate({children}:{children:(session:CompanySession,onSwitch:()=>void)=>ReactNode}){
 const router=useRouter();
 const [platform,setPlatform]=useState(false);
 const [session,setSession]=useState<CompanySession|null>(null),[companies,setCompanies]=useState<Company[]>([]);
 const [owner,setOwner]=useState(''),[email,setEmail]=useState(''),[name,setName]=useState(''),[error,setError]=useState('');
 const [busy,setBusy]=useState(true),[loaded,setLoaded]=useState(false),[offline,setOffline]=useState(false),[vaults,setVaults]=useState<VaultInfo[]>([]);
 const [vault,setVault]=useState(''),[pin,setPin]=useState('');
 async function load(autoSelect=true){
  try{
   const r=await fetch('/api/companies',{cache:'no-store'});
   setError('');
   const j=await r.json() as {error?:string;user:{id:string;email:string};companies:Company[];platform_admin?:boolean};
   if(!r.ok){lockVaults();setOffline(false);setOwner('');setCompanies([]);throw new Error(j.error);}
    setOwner(j.user.id);setEmail(j.user.email);setCompanies(j.companies);setOffline(false);
   if(j.platform_admin){lockVaults();setPlatform(true);router.replace('/superadmin');return;}
   setPlatform(false);
   let saved='';try{saved=localStorage.getItem('terrafleet-company:'+j.user.id)||'';}catch{}
   const activeCompanies=j.companies.filter(c=>!c.status||c.status==='active');
   const selected=activeCompanies.find((c:Company)=>c.id===saved)||(activeCompanies.length===1?activeCompanies[0]:null);
   if(selected&&autoSelect)setSession({companyId:selected.id,ownerId:j.user.id});
  }catch(e){
   setError((e as Error).message);
   // Authentication errors never silently unlock a previously cached account.
   if(!navigator.onLine||e instanceof TypeError){setOffline(true);setVaults(await listVaults().catch(()=>[]));}
  }finally{setBusy(false);setLoaded(true);}
 }
 useEffect(()=>{
  let active=true;
  // Defer bootstrap so a StrictMode mount/cleanup cannot start a stale login.
  Promise.resolve().then(()=>{if(active)return load();});
  return()=>{active=false;lockVaults();};
 },[]);
 function choose(company:Company){
  if(company.status&&company.status!=='active'){setError('Esta empresa no está activa. Contacta con soporte.');return;}
  lockVaults();
  try{localStorage.setItem('terrafleet-company:'+owner,company.id);}catch{}
  setSession({companyId:company.id,ownerId:owner});
 }
 async function create(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError('');
  try{
   const r=await fetch('/api/companies',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});
   const j=await r.json() as Company&{error?:string};if(!r.ok)throw new Error(j.error);
   choose(j);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function unlock(e:React.FormEvent){
  e.preventDefault();setBusy(true);setError('');
  try{
   const info=vaults.find(v=>v.id===vault);if(!info)throw new Error('Selecciona la copia de tu cuenta.');
   const snapshot=await unlockVault(vault,pin);
   if(Date.parse(snapshot.data.offline_until)<Date.now()){lockVaults();throw new Error('La autorización de siete días venció. Conéctate para renovarla; los pendientes siguen guardados.');}
   setPin('');setSession({companyId:info.company,ownerId:info.owner,initialData:snapshot.data});
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 if(session)return children(session,()=>{lockVaults();setSession(null);setPin('');load(false);});
 return <main className="access-shell"><section className="access-intro">
  <div className="access-brand" aria-label={APP_NAME}><BrandLogo/></div>
  <span className="eyebrow">CADA MÁQUINA CUENTA</span><h1>Tu operación.<br/>Un solo lugar.</h1>
  <p>Máquinas, jornadas y mantenimiento. Del trabajo en campo a las decisiones de tu empresa.</p>
  <div className="access-mark"><Tractor size={100}/><span>CONTROL QUE TE ACOMPAÑA AL CAMPO</span></div>
 </section><section className="access-panel">
  <span className="field-kicker">{offline?<WifiOff size={18}/>:<Building2 size={18}/>} {offline?'TRABAJO SIN CONEXIÓN':'ESPACIO PRIVADO'}</span>
  <h2>{offline?'Continúa en campo':companies.length?'Selecciona tu empresa':'Prepara tu empresa'}</h2>
  <p className="muted">{offline?'Desbloquea la información descargada en este dispositivo.':'Cada empresa tiene sus máquinas, su equipo y su información independiente.'}</p>
  {error&&<div role="alert" className="notice notice-warning">{error}</div>}
  {!loaded?<p>Cargando acceso…</p>:offline?<form onSubmit={unlock}>
   <Field label="Copia local"><select className="input" value={vault} onChange={e=>setVault(e.target.value)} required><option value="">Seleccionar cuenta y empresa</option>{vaults.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</select></Field>
   <Field label="PIN del dispositivo"><Input type="password" inputMode="numeric" value={pin} onChange={e=>setPin(e.target.value)} required minLength={6}/></Field>
   <Button variant="primary" loading={busy} type="submit"><LockKeyhole size={17}/>Desbloquear</Button>
   {!vaults.length&&<p>Necesitas iniciar sesión y activar el modo de campo con internet antes de trabajar sin conexión.</p>}
   <Button type="button" onClick={()=>load()}>Reintentar conexión</Button>
  </form>:<>
   {companies.map(company=><button className="company-choice" key={company.id} onClick={()=>choose(company)} disabled={!!company.status&&company.status!=='active'}><span className="company-avatar">{company.name[0]}</span><span><strong>{company.name}</strong><small>{company.status==='suspended'?'Suspendida · contacta con soporte':company.status==='trashed'?'En papelera · contacta con soporte':company.role==='operator'?'Operario':'Equipo de empresa'}</small></span><ArrowUpRight size={20}/></button>)}
   {platform?<Link className="btn btn-primary" href="/superadmin" prefetch={false}>Abrir consola de plataforma</Link>:owner?<form onSubmit={create}><h3>{companies.length?'Crear otra empresa':'Crear mi empresa'}</h3><Field label="Nombre de la empresa"><Input value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={150} placeholder="Ej. Maquinaria del Sur"/></Field><Button type="submit" variant="primary" loading={busy}>Crear espacio privado<ArrowUpRight size={17}/></Button><p className="muted">{email} será su administrador.</p></form>:<Link className="btn btn-primary" href="/login" prefetch={false}>Iniciar sesión</Link>}
   {owner&&<form action="/auth/signout" method="post" onSubmit={()=>lockVaults()}><button type="submit" className="text-button">Cerrar sesión de la cuenta</button></form>}
  </>}
 </section></main>;
}
