'use client';
import { createContext,useContext,useEffect,useRef,useState,useCallback,useSyncExternalStore,type ReactNode } from 'react';
import { Gauge,Clock3,Wifi,WifiOff,CloudUpload,ShieldCheck,Plus,AlertTriangle,LockKeyhole,Download,Check,Tractor } from 'lucide-react';
import { useFleet } from './fleet-context';
import { Button,Field,Input,Select,Modal,Empty,Badge } from './fleet-ui';
import { MachineImage } from './machine-photo';
import { number,today,dateLabel,type Machine,type UsageLog } from '@/lib/domain';
import { usageHours,type UsageInput } from '@/lib/usage-domain';
import { enableOffline,unlockVault,listVaults,vaultId,readVault,updateVault,queueItem,restoreQueue,prepareFieldShell,fieldData,type QueuedItem } from '@/lib/offline';
import type { SyncResult } from '@/lib/usage-server';
import {EXPORT_FILES} from '@/lib/brand';

type FieldContextValue={
 online:boolean;unlocked:boolean;items:QueuedItem[];syncing:boolean;
 sync:()=>Promise<void>;save:(input:UsageInput)=>Promise<void>;unlock:(pin:string)=>Promise<void>;
};
const FieldContext=createContext<FieldContextValue|null>(null);
function useField(){const c=useContext(FieldContext);if(!c)throw new Error('Falta el contexto de campo.');return c;}
function subscribeConnection(changed:()=>void){
 window.addEventListener('online',changed);window.addEventListener('offline',changed);
 return()=>{window.removeEventListener('online',changed);window.removeEventListener('offline',changed);};
}
const connectionSnapshot=()=>navigator.onLine;
const serverConnectionSnapshot=()=>true;

export function FieldworkProvider({children}:{children:ReactNode}){
 const c=useFleet(),[unlocked,setUnlocked]=useState(false),[items,setItems]=useState<QueuedItem[]>([]),[syncing,setSyncing]=useState(false);
 const online=useSyncExternalStore(subscribeConnection,connectionSnapshot,serverConnectionSnapshot);
 const syncingRef=useRef(false);
 const {notify,reload,workspace,data}=c;
 const companyId=data.company.id;
 const id=vaultId(c.data.user.id,c.data.company.id,c.workspace);
 const refresh=useCallback(async()=>{
  const snapshot=await readVault(id);
  setUnlocked(!!snapshot);setItems(snapshot?.items||[]);
 },[id]);
 const sync=useCallback(async()=>{
  if(syncingRef.current||!navigator.onLine)return;
  syncingRef.current=true;setSyncing(true);
  try{
   const snapshot=await readVault(id);if(!snapshot)return;
   const pending=snapshot.items.filter(i=>i.status==='pending').sort((a,b)=>(a.input.started_at||a.input.date).localeCompare(b.input.started_at||b.input.date)).slice(0,30);
   if(!pending.length)return;
   const r=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json','x-company-id':companyId},
    body:JSON.stringify({workspace,items:pending.map(i=>i.input)})});
   const j=await r.json() as {error?:string;results:SyncResult[]};if(!r.ok)throw new Error(j.error||'No fue posible sincronizar.');
   const results=j.results as SyncResult[];
   await updateVault(id,value=>({...value,items:value.items.flatMap(item=>{
    const result=results.find(r=>r.id===item.input.id);
    if(!result)return [item];
    if(result.status==='accepted'||result.status==='review')return [];
    return [{...item,status:result.status,error:result.error}];
   })}));
   await refresh();
   const reviews=results.filter(r=>r.status==='review').length;
   notify(reviews?`${reviews} registros enviados requieren revisión de la empresa.`:'Registros enviados. Tus horas están sincronizadas.');
   await reload();
  }catch(e){notify((e as Error).message,true);}
  finally{syncingRef.current=false;setSyncing(false);}
 },[id,companyId,workspace,refresh,notify,reload]);
 useEffect(()=>{
  const connection=()=>{if(navigator.onLine)sync();};
  const changed=()=>{refresh().catch(e=>notify((e as Error).message,true));};
  window.addEventListener('online',connection);window.addEventListener('offline',connection);
  window.addEventListener('terrafleet-fieldwork',changed);
  readVault(id).then(snapshot=>{setUnlocked(!!snapshot);setItems(snapshot?.items||[]);return sync();}).catch(e=>notify((e as Error).message,true));
  const interval=setInterval(()=>sync(),30000);
  if(process.env.NODE_ENV!=='development'&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>notify('No se pudo preparar la aplicación para abrirla sin conexión.',true));
  return()=>{clearInterval(interval);window.removeEventListener('online',connection);window.removeEventListener('offline',connection);window.removeEventListener('terrafleet-fieldwork',changed);};
 },[id,refresh,sync,notify]);
 useEffect(()=>{
  let active=true;
  readVault(id).then(snapshot=>{
   if(snapshot&&active)return updateVault(id,value=>({...value,data:fieldData(data),saved_at:new Date().toISOString()}));
  }).catch(e=>notify((e as Error).message,true));
  return()=>{active=false;};
 },[id,data,notify]);
 async function unlock(pin:string){
  if(navigator.onLine)await prepareFieldShell();
  const exists=(await listVaults()).some(v=>v.id===id);
  if(exists)await unlockVault(id,pin);
  else{
   if(!navigator.onLine)throw new Error('Necesitas internet para activar el modo de campo por primera vez.');
   await enableOffline(c.data,c.workspace,pin);
  }
  await updateVault(id,value=>({...value,data:fieldData(c.data),saved_at:new Date().toISOString()}));
  await refresh();c.notify('Modo de campo listo. Los registros locales están cifrados con tu PIN.');await sync();
 }
 async function save(input:UsageInput){
  usageHours(input);
  const snapshot=await readVault(id);
  if(snapshot){
   await queueItem(id,input);await refresh();
   c.notify('Registro guardado en este dispositivo. Pendiente de sincronizar.');
   if(navigator.onLine)await sync();
   return;
  }
  if(!navigator.onLine)throw new Error('Activa o desbloquea el modo de campo antes de registrar sin conexión.');
  const r=await fetch('/api/sync',{method:'POST',headers:{'Content-Type':'application/json','x-company-id':c.data.company.id},body:JSON.stringify({workspace:c.workspace,items:[input]})});
  const j=await r.json() as {error?:string;results:SyncResult[]};if(!r.ok)throw new Error(j.error);
  const result=j.results[0] as SyncResult;
  if(result.status==='invalid'||result.status==='blocked')throw new Error(result.error);
  c.notify(result.status==='review'?'Registro enviado para revisión.':'Jornada registrada.');await c.reload();
 }
 return <FieldContext.Provider value={{online,unlocked,items,syncing,sync,save,unlock}}>{children}</FieldContext.Provider>;
}

export function FieldStatus(){
 const f=useField();
 return <div className={'field-connection '+(!f.online?'is-offline':'')}>
  <span>{f.online?<Wifi size={16}/>:<WifiOff size={16}/>}<strong>{f.online?'Con conexión':'Sin conexión'}</strong><small>{f.items.length?`${f.items.length} registros en este dispositivo`:f.unlocked?'Modo de campo desbloqueado':'Activa el modo de campo para trabajar sin internet'}</small></span>
  {f.items.length>0&&<Button variant="small" loading={f.syncing} disabled={!f.online} onClick={f.sync}><CloudUpload size={16}/>Sincronizar</Button>}
 </div>;
}

export function UsageView(){
 const c=useFleet(),f=useField(),[form,setForm]=useState<{machine:Machine;fault:boolean}|null>(null),[pin,setPin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[showPin,setShowPin]=useState(false);
 const [review,setReview]=useState<UsageLog|null>(null),[reason,setReason]=useState('');
 const hours=c.data.usage_logs.filter(l=>l.kind==='usage'&&l.status==='accepted'&&l.date===today()).reduce((sum,l)=>sum+l.hours,0);
 const reviewCount=c.data.usage_logs.filter(l=>l.status==='review').length;
 async function unlock(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await f.unlock(pin);setPin('');setShowPin(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function decide(decision:'accept'|'reject'){
  if(!review)return;setBusy(true);setError('');
  try{
   const r=await fetch('/api/usage/review',{method:'POST',headers:{'Content-Type':'application/json','x-company-id':c.data.company.id},body:JSON.stringify({workspace:c.workspace,id:review.id,decision,reason})});
   const j=await r.json() as {error?:string};if(!r.ok)throw new Error(j.error);setReview(null);setReason('');await c.reload();c.notify('Revisión registrada en el historial.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 function exportPending(){
  const blob=new Blob([JSON.stringify({company:c.data.company.id,owner:c.data.user.id,mode:c.workspace,exported_at:new Date().toISOString(),items:f.items},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=EXPORT_FILES.pending;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  c.notify('La copia exportada contiene datos sin cifrar. Guárdala en un lugar seguro.');
 }
 async function restore(e:React.ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  try{
   if(!f.unlocked)throw new Error('Desbloquea primero el modo de campo.');
   if(file.size>2*1024*1024)throw new Error('La copia debe pesar menos de 2 MB.');
   await restoreQueue(vaultId(c.data.user.id,c.data.company.id,c.workspace),JSON.parse(await file.text()));
   c.notify('Copia restaurada sin reemplazar los registros existentes.');await f.sync();
  }catch(e){c.notify((e as Error).message,true);}
 }
 return <>
  <FieldStatus/>
  <section className="field-overview">
   <div><span className="eyebrow">BITÁCORA DE CAMPO</span><h2>{c.data.user.role==='operator'?'Tu jornada empieza aquí.':'Cada hora, en su máquina.'}</h2><p>Registra el uso real y reporta las novedades del equipo.</p></div>
   <div className="field-totals"><span><strong>{number(hours)}<small> h</small></strong>registradas hoy</span><span><strong>{f.items.length+reviewCount}</strong>por enviar o revisar</span></div>
  </section>
  <div className="field-toolbar"><h2>{c.data.user.role==='operator'?'Mis máquinas':'Máquinas de la empresa'}</h2><div className="button-row"><label className="btn btn-small">Restaurar pendientes<input type="file" accept="application/json,.json" onChange={restore} hidden/></label><Button onClick={()=>setShowPin(true)}><LockKeyhole size={16}/>{f.unlocked?'Actualizar copia de campo':'Preparar / desbloquear sin conexión'}</Button></div></div>
  {c.data.machines.length?<div className="field-machine-grid">{c.data.machines.map(machine=><article className="field-machine-card" key={machine.id}>
   <div className="field-machine-top"><span className="code-tag">{machine.code}</span><Badge status={machine.status}/></div>
   {machine.photo_id?<div className="field-machine-photo"><MachineImage machine={machine}/></div>:<span className="field-machine-icon"><Tractor size={36}/></span>}<h3>{machine.name}</h3><p>{machine.location||'Ubicación sin registrar'}</p>
   <div className="field-machine-meter"><span>{machine.usage_mode==='manual'?<Clock3 size={19}/>:<Gauge size={19}/>}<strong>{number(machine.hours)} h</strong></span><small>{machine.usage_mode==='manual'?'Uso declarado · sin horómetro':'Uso medido · con horómetro'}</small></div>
   <Button variant="primary" disabled={machine.status==='retired'} onClick={()=>setForm({machine,fault:false})}><Plus size={17}/>Registrar jornada</Button>
   <button className="text-button field-fault" disabled={machine.status==='retired'} onClick={()=>setForm({machine,fault:true})}><AlertTriangle size={15}/>Reportar falla</button>
  </article>)}</div>:<section className="panel"><Empty title="Todavía no tienes máquinas disponibles" description="El administrador debe registrar los equipos y asignarlos a tu cuenta."/></section>}
  {f.items.length>0&&<section className="panel field-pending"><div className="section-title"><div><h2>Guardados en este dispositivo</h2><p>No borres los datos del navegador antes de sincronizar.</p></div><Button variant="small" onClick={exportPending}><Download size={16}/>Respaldar pendientes</Button></div>
   {f.items.map(item=><div className="field-pending-row" key={item.input.id}><CloudUpload size={20}/><span><strong>{c.data.machines.find(m=>m.id===item.input.machine_id)?.code||'Equipo'} · {dateLabel(item.input.date,true)}</strong><small>{item.input.kind==='fault'?'Reporte de falla':`${number(usageHours(item.input))} horas`} · {item.error||'Pendiente de sincronizar'}</small></span>
    {item.status!=='pending'&&<Button variant="small" onClick={async()=>{await updateVault(vaultId(c.data.user.id,c.data.company.id,c.workspace),s=>({...s,items:s.items.map(i=>i.input.id===item.input.id?{...i,status:'pending'}:i)}));await f.sync();}}>Reintentar</Button>}
   </div>)}
  </section>}
  <section className="panel field-history"><div className="section-title"><div><h2>Historial de jornadas y novedades</h2><p>Últimos 1.000 registros. Las horas en revisión todavía no se acumulan.</p></div></div>
   {c.data.usage_logs.length?<div className="table-scroll"><table><thead><tr><th>Fecha / equipo</th><th>Operario</th><th>Registro</th><th>Horas</th><th>Estado</th><th/></tr></thead><tbody>{c.data.usage_logs.map(log=><tr key={log.id}>
    <td>{dateLabel(log.date,true)}<small className="block muted">{c.data.machines.find(m=>m.id===log.machine_id)?.code||'Equipo no asignado'}</small></td><td>{log.author}</td>
    <td>{log.kind==='fault'?'Falla':log.mode==='meter'?'Horómetro':'Uso declarado'}<small className="block muted">{log.location}</small></td><td>{log.kind==='fault'?'—':number(log.hours)+' h'}</td>
    <td><Badge status={log.status==='accepted'?'completed':log.status==='review'?'soon':'returned'} label={log.status==='accepted'?'Validado':log.status==='review'?'En revisión':'Rechazado'}/></td>
    <td><button className="text-button" onClick={()=>{setReview(log);setError('');setReason('');}}>Ver registro</button></td>
   </tr>)}</tbody></table></div>:<Empty title="El historial empieza con la primera jornada"/>}
  </section>
  {form&&<Modal title={form.fault?'Reportar falla':'Registrar jornada'} subtitle={form.machine.code+' · '+form.machine.name} onClose={()=>setForm(null)}><UsageForm machine={form.machine} fault={form.fault} onDone={()=>setForm(null)}/></Modal>}
  {showPin&&<Modal title="Modo de campo" subtitle="Copia local cifrada y separada por cuenta, empresa y espacio." onClose={()=>setShowPin(false)}><form onSubmit={unlock}>
   <div className="notice notice-info"><ShieldCheck size={20}/><span>Elige un PIN de 6 a 12 dígitos para la primera descarga, o escribe el PIN existente. No podemos recuperarlo. Sincroniza antes de borrar los datos del navegador.</span></div>
   <Field label="PIN local"><Input type="password" inputMode="numeric" autoComplete="off" minLength={6} maxLength={12} pattern="[0-9]{6,12}" value={pin} onChange={e=>setPin(e.target.value)} required/></Field>
   <p className="muted">La autorización de campo dura siete días desde la última conexión validada. Solo se descargan datos operativos; no se guardan gastos ni documentos.</p>
   {error&&<p role="alert" className="red">{error}</p>}<div className="form-footer"><Button type="button" onClick={()=>setShowPin(false)}>Cancelar</Button><Button variant="primary" loading={busy} type="submit"><LockKeyhole size={16}/>Preparar dispositivo</Button></div>
  </form></Modal>}
  {review&&<Modal title={review.kind==='fault'?'Reporte de falla':'Detalle de jornada'} subtitle={review.author+' · '+dateLabel(review.date)} onClose={()=>setReview(null)}>
   <dl className="detail-grid"><div><dt>Modalidad</dt><dd>{review.mode==='meter'?'Horómetro':review.mode==='manual'?'Horas declaradas':'Falla'}</dd></div><div><dt>Horas</dt><dd>{number(review.hours)}</dd></div><div><dt>Lecturas</dt><dd>{review.meter_start??'—'} → {review.meter_end??'—'}</dd></div><div><dt>Obra</dt><dd>{review.location||'Sin registrar'}</dd></div></dl>
   <p className="notes-box">{review.notes||'Sin observaciones'}</p>
   {review.review_reason&&<div className="notice notice-warning">{review.review_reason}</div>}
   {review.status==='review'&&c.data.user.role==='admin'&&<><Field label="Justificación de la revisión"><textarea className="input" value={reason} onChange={e=>setReason(e.target.value)} minLength={5}/></Field><p className="muted">No se permiten jornadas superpuestas ni cambios de contador incompatibles. Si hay errores, rechaza el registro y solicita uno corregido.</p>{error&&<p role="alert" className="red">{error}</p>}<div className="form-footer"><Button disabled={!f.online||reason.trim().length<5} loading={busy} onClick={()=>decide('reject')}>Rechazar</Button><Button variant="primary" disabled={!f.online||reason.trim().length<5} loading={busy} onClick={()=>decide('accept')}><Check size={17}/>Validar registro</Button></div></>}
  </Modal>}
 </>;
}

function UsageForm({machine,fault,onDone}:{machine:Machine;fault:boolean;onDone:()=>void}){
 const f=useField(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [id]=useState(()=>crypto.randomUUID()),[createdAt]=useState(()=>new Date().toISOString());
 const [date,setDate]=useState(today()),[direct,setDirect]=useState(false);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setError('');
  const values=Object.fromEntries(new FormData(e.currentTarget));
  const n=(value:FormDataEntryValue|undefined)=>value===undefined||value===''?null:Number(value);
  const timestamp=(value:FormDataEntryValue|undefined)=>value?new Date(String(value)+'-05:00').toISOString():null;
  try{
   const input:UsageInput={id,machine_id:machine.id,kind:fault?'fault':'usage',mode:fault?'fault':machine.usage_mode,date,
    started_at:timestamp(values.started_at),ended_at:timestamp(values.ended_at),pause_minutes:Number(values.pause_minutes||0),
    meter_start:n(values.meter_start),meter_end:n(values.meter_end),meter_segment:machine.hours_segment,
    declared_hours:n(values.declared_hours),location:String(values.location||''),notes:String(values.notes||''),severity:values.severity==='high'?'high':'normal',client_created_at:createdAt};
   usageHours(input);await f.save(input);onDone();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <form onSubmit={submit}>
  {!f.online&&<div className="notice notice-info"><WifiOff size={18}/>Se guardará en este dispositivo hasta recuperar conexión.</div>}
  {error&&<div className="notice notice-warning" role="alert">{error}</div>}
  <div className="form-grid"><Field label="Fecha de la jornada"><Input type="date" value={date} onChange={e=>setDate(e.target.value)} max={today()} required/></Field>
   <Field label="Obra / ubicación"><Input name="location" defaultValue={machine.location} maxLength={300}/></Field>
   {!fault&&<>
    {machine.usage_mode==='manual'&&<label className="checkbox-line field-wide"><input type="checkbox" checked={direct} onChange={e=>setDirect(e.target.checked)}/>Declarar horas directamente, sin horario (requiere revisión)</label>}
    {!direct?<><Field label="Inicio · hora de Colombia"><Input key={'start-'+date} type="datetime-local" name="started_at" defaultValue={date+'T07:00'} required/></Field><Field label="Final · hora de Colombia"><Input key={'end-'+date} type="datetime-local" name="ended_at" defaultValue={date+'T16:00'} required/></Field>{machine.usage_mode==='manual'&&<Field label="Pausas / tiempo detenido (minutos)"><Input type="number" name="pause_minutes" min="0" max="1439" defaultValue="60" required/></Field>}</>:<Field label="Horas efectivas de uso"><Input type="number" name="declared_hours" min="0.01" max="24" step="0.01" required/></Field>}
    {machine.usage_mode==='meter'&&<><Field label="Horómetro inicial"><Input type="number" name="meter_start" min="0" step="0.01" defaultValue={machine.hours-machine.hours_offset} required/></Field><Field label="Horómetro final"><Input type="number" name="meter_end" min="0" step="0.01" required/></Field></>}
   </>}
   {fault&&<Field label="Prioridad"><Select name="severity"><option value="normal">Normal · requiere atención</option><option value="high">Alta · equipo fuera de servicio</option></Select></Field>}
   <Field label={fault?'Describe la falla':'Trabajo realizado / observaciones'} wide><textarea name="notes" className="input" rows={4} required={fault||direct} minLength={fault||direct?5:undefined} maxLength={3000}/></Field>
  </div>
  <p className="muted">{machine.usage_mode==='manual'?'Las horas declaradas se distinguen de las medidas por horómetro.':'La diferencia entre las lecturas determina el uso de la máquina.'} Los pendientes todavía no modifican el acumulado del servidor.</p>
  <div className="form-footer"><Button type="button" disabled={busy} onClick={onDone}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}><Check size={17}/>{f.unlocked?'Guardar y sincronizar':'Enviar registro'}</Button></div>
 </form>;
}
