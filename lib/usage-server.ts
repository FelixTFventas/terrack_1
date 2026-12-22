import { usageSchema } from './usage-validation';
import { usageHours, overlaps, type UsageInput } from './usage-domain';
import { AppError,statement,first,rows,database,assigned,record,revisionGuard,auditStatement,now,uid,type Actor } from './server';
import type { Machine,UsageLog } from './domain';
import type {PreparedStatement} from './database';

type StoredLog=UsageLog&{workspace:string;payload:string;meter_segment:number|null};
export type SyncResult={id:string;status:'accepted'|'review'|'invalid'|'blocked';error?:string};

function effects(a:Actor,ws:string,m:Machine,input:UsageInput,hours:number) {
 const q:PreparedStatement[]=[];
 if(input.kind==='fault'){
  const id='fault-'+input.id;
  q.push(statement(`INSERT INTO maintenance(id,workspace,machine_id,title,type,priority,responsible,status,due_date,scheduled_date,notes,created_at)
   VALUES(?,?,?,?,'corrective',?,?,'scheduled',?,?,?,?)`,id,ws,m.id,input.notes.slice(0,180),input.severity,a.name,input.date,input.date,input.notes,now()));
  if(input.severity==='high')q.push(statement("UPDATE machines SET status='stopped' WHERE id=?",m.id));
 }else if(input.mode==='manual'){
  const total=Math.round((m.hours+hours)*1000)/1000;
  q.push(statement('UPDATE machines SET hours=?,last_reading=MAX(COALESCE(last_reading,?),?) WHERE id=?',total,input.date,input.date,m.id));
  q.push(statement(`INSERT INTO readings(id,machine_id,kind,raw_value,value,segment,date,author,note)
   VALUES(?,?,'hours',?,?,?,?,?,?)`,'usage-'+input.id,m.id,total-m.hours_offset,total,m.hours_segment,input.date,a.name,'Horas declaradas. Jornada '+input.id));
 }else{
  const total=input.meter_end!+m.hours_offset;
  // Late reviewed logs may complete history but must never decrease a counter.
  q.push(statement('UPDATE machines SET hours=MAX(hours,?),last_reading=MAX(COALESCE(last_reading,?),?) WHERE id=?',total,input.date,input.date,m.id));
  q.push(statement(`INSERT INTO readings(id,machine_id,kind,raw_value,value,segment,date,author,note)
   VALUES(?,?,'hours',?,?,?,?,?,?)`,'usage-'+input.id,m.id,input.meter_end,total,m.hours_segment,input.date,a.name,'Horómetro. Jornada '+input.id));
 }
 return q;
}

async function conflict(a:Actor,m:Machine,input:UsageInput,ws:string) {
 if(a.role==='operator'&&!await assigned(a,m.id))return 'La asignación cambió mientras el dispositivo estaba desconectado.';
 if(m.status==='retired')return 'El equipo está retirado.';
 if(input.kind==='fault')return '';
 if(input.mode!==m.usage_mode)return 'La modalidad del equipo cambió. Revisa el registro original.';
 if(input.mode==='meter'&&input.meter_segment!==m.hours_segment)return 'El horómetro fue reemplazado después de descargar la máquina.';
 const logs=await rows<UsageLog>("SELECT * FROM usage_logs WHERE workspace=? AND machine_id=? AND kind='usage' AND status='accepted'",ws,m.id);
 if(logs.some(log=>overlaps(input,log)))return 'La jornada se superpone con otro registro de este equipo.';
 if(input.mode==='meter'&&input.meter_start!+m.hours_offset<m.hours-0.001)return 'La lectura inicial es anterior al acumulado actual. Revisa el historial.';
 if(input.mode==='manual'&&!input.started_at)return 'Horas declaradas directamente: necesitan revisión del administrador.';
 return '';
}

export async function syncItem(a:Actor,ws:string,raw:unknown):Promise<SyncResult> {
 const input=usageSchema.parse(raw);
 let hours:number;
 try{hours=usageHours(input);}catch(e){throw new AppError((e as Error).message);}
 if(Date.parse(input.client_created_at)>Date.now()+60000)throw new AppError('Revisa la fecha y hora del dispositivo.');
 const payload=JSON.stringify(input);
 const existing=await first<StoredLog>('SELECT * FROM usage_logs WHERE id=?',input.id);
 if(existing){
  if(existing.workspace!==ws||existing.member_id!==a.memberId||existing.payload!==payload)throw new AppError('El identificador ya pertenece a otro registro. No se sobrescribió.',409);
  return {id:input.id,status:existing.status==='rejected'?'review':existing.status,error:existing.review_reason||undefined};
 }
 const machine=await record<Machine>('machines',input.machine_id,ws);
 if(!['admin','maintenance','operator'].includes(a.role))throw new AppError('Tu perfil no permite registrar jornadas.',403);
 if(a.role==='operator'&&!await first('SELECT id FROM machine_assignments WHERE machine_id=? AND member_id=?',machine.id,a.memberId))throw new AppError('No tienes asignación para esta máquina.',403);
 let reason=await conflict(a,machine,input,ws);
 const save=async(reviewReason:string)=>{
  const status=reviewReason?'review':'accepted';
  await database().batch([
   ...revisionGuard(machine),
   statement(`INSERT INTO usage_logs(id,workspace,machine_id,member_id,kind,mode,date,started_at,ended_at,pause_minutes,
    meter_start,meter_end,meter_segment,hours,location,notes,severity,client_created_at,received_at,status,review_reason,payload)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    input.id,ws,machine.id,a.memberId,input.kind,input.mode,input.date,input.started_at,input.ended_at,input.pause_minutes,
    input.meter_start,input.meter_end,input.meter_segment,hours,input.location,input.notes,input.severity,input.client_created_at,now(),status,reviewReason,payload),
   ...(!reviewReason?effects(a,ws,machine,input,hours):[]),
   auditStatement(a,ws,'sync_'+input.kind,input.id,JSON.stringify({status,hours,reason:reviewReason})),
  ]);
  return {id:input.id,status,error:reviewReason||undefined} as SyncResult;
 };
 try{return await save(reason);}catch(e){
  const message=e instanceof Error?e.message:'';
  // Concurrent retries are acknowledged only after checking the original payload.
   if(/UNIQUE|duplicate|valid=1|write_guards_valid/i.test(message)){
   const original=await first<StoredLog>('SELECT * FROM usage_logs WHERE id=?',input.id);
   if(original?.workspace===ws&&original.member_id===a.memberId&&original.payload===payload)
    return {id:input.id,status:original.status==='rejected'?'review':original.status,error:original.review_reason||undefined};
  }
   if(/valid=1|write_guards_valid|usage_overlap/i.test(message)){
   const current=await record<Machine>('machines',machine.id,ws);
   Object.assign(machine,current);
   reason='El equipo recibió otro registro al sincronizar. Revisa las lecturas y el horario.';
   return save(reason);
  }
  throw e;
 }
}

export async function reviewUsage(a:Actor,ws:string,id:string,decision:'accept'|'reject',reason:string) {
 if(a.role!=='admin')throw new AppError('Solo el administrador puede revisar jornadas.',403);
 const log=await first<StoredLog>("SELECT * FROM usage_logs WHERE id=? AND workspace=? AND status='review'",id,ws);
 if(!log)throw new AppError('El registro no existe o ya fue revisado.',409);
 const machine=await record<Machine>('machines',log.machine_id,ws);
 const input=usageSchema.parse(JSON.parse(log.payload));
 if(decision==='accept'&&input.kind==='usage'){
  if(input.mode!==machine.usage_mode||input.mode==='meter'&&input.meter_segment!==machine.hours_segment)
   throw new AppError('La modalidad o el contador cambiaron. Rechaza este registro y crea uno corregido.');
 }
 // Serialize review status and counter effects, even when a fault does not update hours.
 const guardId=uid();
 const q=[
  ...revisionGuard(machine),
  statement("INSERT INTO write_guards(id,valid) SELECT ?,status='review' FROM usage_logs WHERE id=?",guardId,id),
  statement('DELETE FROM write_guards WHERE id=?',guardId),
  statement('UPDATE usage_logs SET status=?,review_reason=?,reviewed_by=?,reviewed_at=? WHERE id=?',decision==='accept'?'accepted':'rejected',reason,a.email,now(),id),
  ...(decision==='accept'?effects(a,ws,machine,input,log.hours):[]),
  // Invalidates simultaneously validated review batches, including rejected records.
  statement('UPDATE machines SET revision=revision+1 WHERE id=?',machine.id),
  auditStatement(a,ws,'review_usage',id,JSON.stringify({decision,reason})),
 ];
 await database().batch(q);
}
