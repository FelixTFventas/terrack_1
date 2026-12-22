'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {ArrowRight,Building2,CheckCircle2,ChevronLeft,ChevronRight,History,KeyRound,LockKeyhole,LogOut,RefreshCw,Search,ShieldCheck,ShieldOff as ShieldPause,Smartphone,Trash2,Undo2,Users,X} from 'lucide-react';
import {BrandLogo} from './brand-logo';
import {Button,Field,Input,Modal} from './fleet-ui';
import {createClient} from '@/lib/supabase/client';
import {lockVaults} from '@/lib/offline';
import {PLATFORM_ACTION,PLATFORM_STATUS,type PlatformCompany,type PlatformDetail,type PlatformListing,type PlatformMember,type PlatformAudit} from '@/lib/platform-domain';

type Session={user:{id:string;email:string};requires_mfa:boolean;has_factor:boolean;expires_at:string|null};
type Action={company:PlatformCompany;operation:'suspend'|'reactivate'|'trash'|'restore'|'recovery';member?:PlatformMember};
class RequestError extends Error{constructor(message:string,public status:number,public code?:string){super(message);}}
async function api<T>(path:string,body?:unknown):Promise<T>{
 const response=await fetch(path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await response.json();
 if(!response.ok)throw new RequestError(data.error||'No se pudo completar la solicitud.',response.status,data.code);
 return data as T;
}
function date(value:string|null){return value?new Intl.DateTimeFormat('es-CO',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Bogota'}).format(new Date(value)):'—';}
function State({company}:{company:PlatformCompany}){return <span className={'platform-state '+company.status}><i/>{PLATFORM_STATUS[company.status]}</span>;}
export function PlatformConsole(){
 const [phase,setPhase]=useState<'loading'|'denied'|'mfa'|'ready'>('loading');
 const [session,setSession]=useState<Session|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [tab,setTab]=useState<'companies'|'audit'>('companies'),[search,setSearch]=useState(''),[term,setTerm]=useState('');
 const [filter,setFilter]=useState('all'),[offset,setOffset]=useState(0),[revision,setRevision]=useState(0);
 const [listing,setListing]=useState<PlatformListing|null>(null),[audit,setAudit]=useState<{items:PlatformAudit[];total:number}|null>(null);
 const [detail,setDetail]=useState<PlatformDetail|null>(null),[action,setAction]=useState<Action|null>(null),[busy,setBusy]=useState(false);
 const readSeq=useRef(0);
 const fail=useCallback((e:unknown)=>{
  if(e instanceof RequestError&&(e.code==='MFA_REQUIRED'||e.status===401||e.status===403)){
   readSeq.current++;setListing(null);setAudit(null);setDetail(null);setAction(null);
   setPhase(e.code==='MFA_REQUIRED'?'mfa':'denied');
  }
  setError(e instanceof Error?e.message:'No fue posible conectar con la plataforma.');
 },[]);
 const loadSession=useCallback(async()=>{
  try{
   const value=await api<Session>('/api/platform/session');setSession(value);setError('');
   if(value.requires_mfa){readSeq.current++;setListing(null);setAudit(null);setDetail(null);setAction(null);setPhase('mfa');}
   else setPhase('ready');
  }catch(e){fail(e);setPhase('denied');}
 },[fail]);
 useEffect(()=>{let active=true;Promise.resolve().then(()=>{if(active)return loadSession();});return()=>{active=false;};},[loadSession]);
 useEffect(()=>{
  if(phase!=='ready')return;
  const timer=setInterval(()=>{loadSession();},30000);
  const focus=()=>{loadSession();};
  window.addEventListener('focus',focus);
  return()=>{clearInterval(timer);window.removeEventListener('focus',focus);};
 },[phase,loadSession]);
 useEffect(()=>{
  if(phase!=='ready')return;
  let active=true;
  const sequence=++readSeq.current;
  const query=new URLSearchParams({q:term,status:filter,offset:String(offset)});
  const path=tab==='companies'?'/api/platform/companies?'+query:'/api/platform/audit?offset='+offset;
  api<PlatformListing|{items:PlatformAudit[];total:number}>(path).then(value=>{
   if(!active||readSeq.current!==sequence)return;
   if(tab==='companies')setListing(value as PlatformListing);else setAudit(value as {items:PlatformAudit[];total:number});
  }).catch(e=>{if(active)fail(e);});
  return()=>{active=false;};
 },[phase,term,filter,offset,tab,revision,fail]);
 async function open(company:PlatformCompany){
  setBusy(true);setError('');const sequence=readSeq.current;
  try{const value=await api<PlatformDetail>('/api/platform/companies/'+encodeURIComponent(company.id));if(readSeq.current===sequence)setDetail(value);}
  catch(e){fail(e);}finally{setBusy(false);}
 }
 async function submitAction(why:string,confirmation:string,requestId:string){
  if(!action)return;
  setBusy(true);setError('');setNotice('');
  try{
   if(action.operation==='recovery'){
    const value=await api<{status:string;message?:string}>('/api/platform/recovery',{
     company_id:action.company.id,member_id:action.member!.id,request_id:requestId,reason:why,
    });
    setNotice(value.message||(value.status==='sent'?'El envío ya fue aceptado.':'Solicitud registrada; no se volverá a enviar en este reintento.'));
   }else{
    const {company}=await api<{company:PlatformCompany}>('/api/platform/companies',{
     id:action.company.id,operation:action.operation,version:action.company.version,reason:why,confirmation,
    });
    setDetail(current=>current?.company.id===company.id?{...current,company}:current);
    setNotice('Cambio guardado y registrado en auditoría.');
   }
   setAction(null);setRevision(v=>v+1);
  }catch(e){fail(e);throw e;}finally{setBusy(false);}
 }
 function navigate(next:'companies'|'audit'){setTab(next);setOffset(0);setError('');}
 function challenge(){readSeq.current++;setListing(null);setAudit(null);setDetail(null);setAction(null);setPhase('mfa');}
 const total=tab==='companies'?listing?.total||0:audit?.total||0;
 return <div className="platform-shell">
  <header className="platform-header"><div className="platform-brand"><BrandLogo/><span>PLATAFORMA</span></div>
   <div className="platform-header-right"><span><ShieldCheck size={15}/> Cuenta exclusiva</span><form action="/auth/signout" method="post" onSubmit={()=>lockVaults()}><button className="platform-signout" type="submit"><LogOut size={16}/>Cerrar sesión</button></form></div>
  </header>
  {phase==='loading'?<main className="platform-auth"><p role="status">Verificando el acceso de plataforma…</p></main>:
   phase==='denied'?<main className="platform-auth"><LockKeyhole size={38}/><span className="platform-kicker">ACCESO RESTRINGIDO</span><h1>Esta consola no es<br/>un espacio de empresa.</h1><p role="alert">{error||'Inicia sesión con la cuenta exclusiva de superadmin.'}</p><Link className="btn btn-primary" href="/login" prefetch={false}>Iniciar sesión<ArrowRight size={16}/></Link><Link href="/" prefetch={false}>Volver a mi empresa</Link></main>:
   phase==='mfa'?<MfaGate session={session} error={error} onVerified={loadSession}/>:
   <main className="platform-main">
    <section className="platform-title"><div><span className="platform-kicker">CONTROL DE PLATAFORMA / TERRACK</span><h1>Empresas bajo control.<br/><em>Información siempre privada.</em></h1><p>Gestiona el acceso y acompaña a cada empresa, sin entrar a su operación.</p></div>
     <div className="platform-session"><span><ShieldCheck size={17}/> Doble factor verificado</span><small>{session?.user.email}</small><small>Verificación hasta {date(session?.expires_at||null)}</small><button onClick={challenge}>Verificar de nuevo</button></div>
    </section>
    <div className="platform-metrics">{([['active','Empresas activas',Building2],['suspended','Suspendidas',ShieldPause],['trashed','En papelera',Trash2]] as const).map(([key,label,Icon])=><button key={key} onClick={()=>{navigate('companies');setFilter(key);setOffset(0);}}><span><Icon size={18}/>{label}</span><strong>{listing?.counts[key]??'—'}</strong><small>{key==='trashed'?'Datos conservados; sin borrado automático':key==='suspended'?'Acceso bloqueado, registros intactos':'Espacios de trabajo independientes'}</small></button>)}</div>
    <div className="platform-toolbar"><nav aria-label="Secciones de plataforma"><button className={tab==='companies'?'selected':''} onClick={()=>navigate('companies')}><Building2 size={16}/>Empresas</button><button className={tab==='audit'?'selected':''} onClick={()=>navigate('audit')}><History size={16}/>Auditoría</button></nav><Button variant="small" onClick={()=>{setRevision(v=>v+1);setNotice('');}}><RefreshCw size={15}/>Actualizar</Button></div>
    {error&&<div className="notice notice-warning" role="alert">{error}</div>}
    {notice&&<div className="notice notice-info platform-notice" role="status"><CheckCircle2 size={18}/>{notice}<button aria-label="Cerrar mensaje" onClick={()=>setNotice('')}><X size={16}/></button></div>}
    {tab==='companies'?<section className="platform-panel">
     <div className="platform-filters"><form onSubmit={e=>{e.preventDefault();setOffset(0);setTerm(search.trim());}}><Search size={17}/><Input aria-label="Buscar empresas" placeholder="Nombre o ID de empresa" value={search} onChange={e=>setSearch(e.target.value)} maxLength={150}/><Button type="submit" variant="small">Buscar</Button></form><select className="input" aria-label="Estado de empresa" value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0);}}><option value="all">Todos los estados</option><option value="active">Activas</option><option value="suspended">Suspendidas</option><option value="trashed">Papelera</option></select></div>
     <div className="table-scroll"><table><thead><tr><th>Empresa</th><th>Estado</th><th>Equipo</th><th>Máquinas reales</th><th>Creada</th><th/></tr></thead><tbody>
      {listing?.items.map(c=><tr key={c.id}><td><strong>{c.name}</strong><small className="platform-id">{c.id}</small></td><td><State company={c}/></td><td>{c.members} usuarios</td><td>{c.machines}</td><td>{date(c.created_at)}</td><td><Button variant="small" disabled={busy} onClick={()=>open(c)}>Gestionar<ArrowRight size={14}/></Button></td></tr>)}
      {!listing?.items.length&&<tr><td colSpan={6} className="platform-empty">{listing?'No hay empresas con este filtro.':'Cargando empresas…'}</td></tr>}
     </tbody></table></div>
    </section>:<section className="platform-panel"><div className="platform-panel-heading"><h2>Historial de acciones</h2><p>Registro de solo lectura. Los motivos y responsables no se sobrescriben.</p></div><div className="table-scroll"><table><thead><tr><th>Momento · Bogotá</th><th>Acción</th><th>Responsable</th><th>Empresa / motivo</th></tr></thead><tbody>{audit?.items.map(a=><tr key={a.id}><td>{date(a.created_at)}</td><td>{PLATFORM_ACTION[a.action]||a.action}</td><td>{a.actor_email}</td><td><small className="platform-id">{a.company_id||'Plataforma'}</small><span>{a.reason}</span></td></tr>)}{!audit?.items.length&&<tr><td colSpan={4} className="platform-empty">{audit?'Sin eventos registrados.':'Cargando auditoría…'}</td></tr>}</tbody></table></div></section>}
    <div className="platform-pagination"><span>{total} resultados · página {Math.floor(offset/(tab==='companies'?30:50))+1}</span><div><Button variant="small" disabled={!offset} onClick={()=>setOffset(v=>Math.max(0,v-(tab==='companies'?30:50)))}><ChevronLeft size={16}/>Anterior</Button><Button variant="small" disabled={offset+(tab==='companies'?30:50)>=total} onClick={()=>setOffset(v=>v+(tab==='companies'?30:50))}>Siguiente<ChevronRight size={16}/></Button></div></div>
    <footer className="platform-footer"><LockKeyhole size={15}/><span>No hay acceso global a jornadas, gastos, documentos ni fotos. Esta consola requiere conexión y doble factor reciente.</span></footer>
   </main>}
  {phase==='ready'&&detail&&!action&&<Modal title={detail.company.name} subtitle="Gestión de empresa · sin acceso a datos operativos" wide onClose={()=>setDetail(null)}>
   <div className="platform-detail-head"><State company={detail.company}/><code>{detail.company.id}</code></div>
   {detail.company.reason&&<div className="notice notice-info">Último motivo: {detail.company.reason}</div>}
   <div className="platform-detail-counts"><span><Users size={18}/>{detail.company.members} usuarios activos</span><span><Building2 size={18}/>{detail.company.machines} máquinas reales</span></div>
   <div className="platform-detail-actions">
    {detail.company.status==='active'&&<Button onClick={()=>setAction({company:detail.company,operation:'suspend'})}><ShieldPause size={16}/>Suspender empresa</Button>}
    {detail.company.status==='suspended'&&<Button onClick={()=>setAction({company:detail.company,operation:'reactivate'})}><CheckCircle2 size={16}/>Reactivar empresa</Button>}
    {detail.company.status!=='trashed'?<Button onClick={()=>setAction({company:detail.company,operation:'trash'})}><Trash2 size={16}/>Enviar a papelera</Button>:<Button variant="primary" onClick={()=>setAction({company:detail.company,operation:'restore'})}><Undo2 size={16}/>Restaurar empresa</Button>}
   </div>
   {detail.company.status==='trashed'&&<div className="notice notice-warning">Registros conservados. Retención mínima hasta {date(detail.company.retention_until)}. No hay borrado automático. Al restaurar se recupera el estado anterior.</div>}
   <h3 className="detail-section-title">Usuarios registrados en la empresa</h3><p className="muted">La recuperación llega al correo verificado de la cuenta, nunca al superadmin. No crea usuarios ni cambia sus permisos.</p>
   <div className="table-scroll"><table><thead><tr><th>Usuario</th><th>Perfil</th><th>Acceso</th></tr></thead><tbody>{detail.members.map(m=><tr key={m.id}><td><strong>{m.name}</strong><small className="platform-id">{m.email}</small></td><td>{m.role}{!m.active?' · Inactivo':''}</td><td><Button variant="small" disabled={!m.active||detail.company.status==='trashed'} onClick={()=>setAction({company:detail.company,operation:'recovery',member:m})}><KeyRound size={14}/>Recuperar acceso</Button></td></tr>)}</tbody></table></div>
  </Modal>}
  {phase==='ready'&&action&&<ActionDialog action={action} busy={busy} onClose={()=>setAction(null)} onSubmit={submitAction}/>}
 </div>;
}
function ActionDialog({action,busy,onClose,onSubmit}:{action:Action;busy:boolean;onClose:()=>void;onSubmit:(reason:string,confirmation:string,id:string)=>Promise<void>}){
 const [reason,setReason]=useState(''),[confirmation,setConfirmation]=useState(''),[error,setError]=useState('');
 const [requestId]=useState(()=>crypto.randomUUID());
 async function submit(e:FormEvent){e.preventDefault();setError('');try{await onSubmit(reason,confirmation,requestId);}catch(e){setError((e as Error).message);}}
 return <Modal title={PLATFORM_ACTION[action.operation]} subtitle={action.company.name} onClose={()=>{if(!busy)onClose();}}><form className="platform-action-form" onSubmit={submit}>
  {action.operation==='suspend'&&<p>Se bloqueará el acceso online y a archivos de esta empresa. No se eliminan registros ni se bloquean otras empresas del usuario. Un dispositivo sin conexión puede conservar su copia hasta vencer la autorización local.</p>}
  {action.operation==='trash'&&<p>La empresa dejará de estar disponible y conservará sus registros. Podrás restaurarla; no se eliminan usuarios compartidos con otras empresas ni hay borrado automático.</p>}
  {action.operation==='restore'&&<p>Se recuperará el estado anterior. Si la empresa estaba suspendida, continuará suspendida hasta que la reactives.</p>}
  {action.operation==='reactivate'&&<p>Los miembros recuperarán el acceso con sus perfiles y asignaciones existentes.</p>}
  {action.operation==='recovery'&&<p>Solicita el enlace oficial para <strong>{action.member?.email}</strong>. El usuario elegirá su contraseña. Su cuenta puede pertenecer a varias empresas: no es una contraseña exclusiva de esta empresa.</p>}
  {error&&<div className="notice notice-warning" role="alert">{error}</div>}
  <Field label="Motivo de la acción"><textarea className="input" required minLength={10} maxLength={1000} rows={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Describe la solicitud y cómo la verificaste."/></Field>
  {action.operation==='trash'&&<Field label="Escribe el nombre exacto de la empresa"><Input required value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" placeholder={action.company.name}/></Field>}
  <div className="form-footer"><Button type="button" onClick={onClose} disabled={busy}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>{PLATFORM_ACTION[action.operation]}</Button></div>
 </form></Modal>;
}
function MfaGate({session,error,onVerified}:{session:Session|null;error:string;onVerified:()=>Promise<void>}){
 const [factors,setFactors]=useState<{id:string;name:string}[]>([]),[selected,setSelected]=useState('');
 const [enrollment,setEnrollment]=useState<{id:string;qr:string;secret:string}|null>(null);
 const [showSecret,setShowSecret]=useState(false),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[localError,setError]=useState('');
 useEffect(()=>{
  let active=true;
  createClient().auth.mfa.listFactors().then(({data,error})=>{
   if(!active)return;
   if(error){setError('No fue posible consultar tus factores de autenticación.');return;}
   const verified=data.totp.map(f=>({id:f.id,name:f.friendly_name||'Aplicación autenticadora'}));
   setFactors(verified);setSelected(verified[0]?.id||'');
  });
  return()=>{active=false;};
 },[]);
 async function enroll(){
  setBusy(true);setError('');
  try{
   const client=createClient(),listed=await client.auth.mfa.listFactors();
   if(listed.error)throw new Error('No fue posible consultar la configuración de doble factor.');
   // Only unfinished enrollments are replaced; never remove a verified factor.
   for(const factor of listed.data.all.filter(f=>f.factor_type==='totp'&&f.status==='unverified')){
    const removed=await client.auth.mfa.unenroll({factorId:factor.id});if(removed.error)throw new Error('No fue posible reiniciar la configuración pendiente.');
   }
   const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Terrack · Plataforma',issuer:'Terrack'});
   if(error)throw new Error('No se pudo preparar el doble factor. Revisa la configuración MFA de Supabase.');
   const qr=data.totp.qr_code.startsWith('data:image/svg+xml')?data.totp.qr_code:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data.totp.qr_code);
   setEnrollment({id:data.id,qr,secret:data.totp.secret});setSelected(data.id);setCode('');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function verify(e:FormEvent){
  e.preventDefault();setBusy(true);setError('');
  try{
   const {error}=await createClient().auth.mfa.challengeAndVerify({factorId:selected,code});
   if(error)throw new Error('Código inválido o vencido. Revisa la hora del dispositivo e inténtalo de nuevo.');
   setCode('');setEnrollment(null);setShowSecret(false);await onVerified();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <main className="platform-auth"><div className="platform-auth-icon"><Smartphone size={30}/></div><span className="platform-kicker">VERIFICACIÓN OBLIGATORIA · SUPERADMIN</span><h1>Un segundo paso.<br/>Toda la plataforma protegida.</h1><p>Usa una aplicación autenticadora como Google Authenticator, Microsoft Authenticator o 1Password. El código se verifica con Supabase, no se guarda en Terrack.</p><small>{session?.user.email}</small>
  {(localError||error)&&<div className="notice notice-warning" role="alert">{localError||error}</div>}
  {!factors.length&&!enrollment?<Button variant="primary" loading={busy} onClick={enroll}><ShieldCheck size={17}/>Configurar doble factor</Button>:<>
   {enrollment&&<div className="platform-enrollment">
    {/* eslint-disable-next-line @next/next/no-img-element -- QR returned by the authenticated Supabase MFA SDK, never remote user HTML. */}
    <img src={enrollment.qr} alt="Código QR para configurar doble factor" width={220} height={220}/>
    <p>Escanea el QR con tu autenticador. No lo compartas ni envíes capturas.</p><button className="text-button" onClick={()=>setShowSecret(v=>!v)}>{showSecret?'Ocultar clave de configuración':'No puedo escanear el QR'}</button>
    {showSecret&&<code>{enrollment.secret}</code>}
   </div>}
   <form className="platform-mfa-form" onSubmit={verify}>
    {factors.length>1&&<Field label="Autenticador"><select className="input" value={selected} onChange={e=>setSelected(e.target.value)}>{factors.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>}
    <Field label="Código de 6 dígitos"><Input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></Field>
    <Button variant="primary" type="submit" loading={busy} disabled={!selected}>Verificar y abrir consola<ArrowRight size={16}/></Button>
   </form>
  </>}
  <p className="platform-auth-note"><LockKeyhole size={14}/> La verificación dura 15 minutos. Si pierdes el autenticador, el propietario deberá recuperar el acceso desde Supabase mediante un procedimiento verificado.</p>
 </main>;
}
