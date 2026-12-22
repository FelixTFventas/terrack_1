import { headers } from 'next/headers';
import { dbContext,database,statement } from './database';
import { AppError } from './errors';
import {sameOrigin} from './request-origin';
import { DEFAULT_SETTINGS, type AppData, type Assignment, type Company, type UsageLog, type UsageDaily } from './domain';
import { APP_NAME } from './brand';

export {AppError,database,statement};
export const rows=async<T=Record<string,unknown>>(sql:string,...args:unknown[])=> (await statement(sql,...args).all<T>()).results;
export const first=async<T=Record<string,unknown>>(sql:string,...args:unknown[])=>statement(sql,...args).first<T>();
export const uid=()=>crypto.randomUUID();
export const now=()=>new Date().toISOString();
export type Actor={id:string;memberId:string;companyId:string;companyName:string;email:string;name:string;role:string};

export async function identity() {
 return dbContext().user;
}

export async function companiesFor(user:Awaited<ReturnType<typeof identity>>):Promise<Company[]> {
 if(user.userId!==dbContext().user.userId)throw new AppError('La sesión cambió.',403);
 return rows<Company>('SELECT * FROM private.my_companies()');
}
export async function isPlatformAdmin(){return !!(await first<{allowed:boolean}>('SELECT private.is_platform_admin() allowed'))?.allowed;}

export async function actor(companyId?:string|null):Promise<Actor>{
 const user=await identity();
 const selected=companyId||(await headers()).get('x-company-id');
 const companies=await companiesFor(user);
 const company=selected?companies.find(c=>c.id===selected):companies.length===1?companies[0]:undefined;
 if(!company)throw new AppError(selected?'Tu cuenta no tiene acceso a esta empresa.':'Selecciona o crea tu empresa.',selected?403:409);
 if(company.status==='suspended')throw new AppError('Esta empresa está suspendida. Contacta con soporte. Los pendientes locales no se han borrado.',423);
 if(company.status==='trashed')throw new AppError('Esta empresa está en la papelera. Contacta con soporte para restaurarla.',410);
 await statement('SELECT private.lock_company_access(?)',company.id).all();
 const member=await first<{id:string;user_id:string|null;name:string;role:string}>(
  'SELECT * FROM members WHERE company_id=? AND active=1 AND (user_id=? OR (email=? AND user_id IS NULL)) LIMIT 1',
  company.id,user.userId,user.email,
 );
 if(!member)throw new AppError('Tu cuenta no tiene acceso a esta empresa.',403);
 if(!member.user_id){
  await statement('UPDATE members SET user_id=? WHERE id=? AND user_id IS NULL',user.userId,member.id).run();
  const claimed=await first<{user_id:string}>('SELECT user_id FROM members WHERE id=?',member.id);
  if(claimed?.user_id!==user.userId)throw new AppError('La invitación ya fue utilizada.',403);
 }
 return {id:user.userId,memberId:member.id,companyId:company.id,companyName:company.name,email:user.email,name:member.name,role:member.role};
}
export function permit(a:Actor,...roles:string[]){if(!roles.includes(a.role))throw new AppError('Tu perfil no permite esta acción.',403);}
export const workspace=(s:unknown)=>{if(s!=='live'&&s!=='demo')throw new AppError('Selecciona un espacio válido.');return s;};
export async function space(a:Actor,mode:unknown) {
 const value=workspace(mode);
 const result=await first<{id:string}>('SELECT id FROM company_spaces WHERE company_id=? AND mode=?',a.companyId,value);
 if(!result)throw new AppError('El espacio no existe en esta empresa.',404);
 return result.id;
}
export async function record<T=Record<string,unknown>>(table:'machines'|'suppliers'|'expenses'|'maintenance',id:string,ws:string){const r=await first<T>(`SELECT * FROM ${table} WHERE id=? AND workspace=?`,id,ws);if(!r)throw new AppError('El registro no existe en este espacio.',404);return r;}
export async function assigned(a:Actor,machineId:string) {
 return !!await first('SELECT id FROM machine_assignments WHERE machine_id=? AND member_id=? AND revoked_at IS NULL',machineId,a.memberId);
}
export async function requireMachine(a:Actor,machineId:string,ws:string) {
 const machine=await record<import('./domain').Machine>('machines',machineId,ws);
 if(a.role==='operator'&&!await assigned(a,machineId))throw new AppError('Solo puedes acceder a tus máquinas asignadas.',403);
 return machine;
}
export function revisionGuard(machine:{id:string;revision:number}) {
 const id=uid();
 return [
  statement('INSERT INTO write_guards(id,valid) SELECT ?,revision=? FROM machines WHERE id=?',id,machine.revision,machine.id),
  statement('DELETE FROM write_guards WHERE id=?',id),
 ];
}
export const auditStatement=(a:Actor,ws:string,action:string,id:string,details:string)=>statement('INSERT INTO audit(id,workspace,actor,action,entity_id,details,created_at) VALUES(?,?,?,?,?,?,?)',uid(),ws,a.email,action,id,details,now());
export function safeOrigin(req:Request){if(!sameOrigin(req))throw new AppError('Solicitud de origen no permitido.',403);}
export function errorResponse(e:unknown){
 if(e instanceof AppError)return Response.json({error:e.message},{status:e.status,headers:{'Cache-Control':'no-store'}});
 if(e instanceof Error&&e.name==='ZodError'){
  const z=e as Error&{issues?:{message:string;path:(string|number)[]}[]};
  return Response.json({error:z.issues?.map(i=>`${i.path.join('.')}: ${i.message}`).slice(0,2).join(' · ')||'Revisa los campos del formulario.'},{status:400});
 }
 const msg=e instanceof Error?e.message:'';
 if(/platform_mfa_required/.test(msg))return Response.json({error:'Verifica tu código de doble factor para continuar.',code:'MFA_REQUIRED'},{status:403,headers:{'Cache-Control':'private, no-store'}});
 if(/platform_forbidden/.test(msg))return Response.json({error:'Tu cuenta no tiene permisos de plataforma.'},{status:403,headers:{'Cache-Control':'private, no-store'}});
 if(/platform_not_found/.test(msg))return Response.json({error:'Empresa o solicitud no encontrada.'},{status:404});
 if(/platform_rate_limit/.test(msg))return Response.json({error:'Ya se solicitó una recuperación recientemente. Espera antes de volver a intentarlo.'},{status:429});
 if(/platform_stale|platform_transition/.test(msg))return Response.json({error:'El estado de la empresa cambió. Actualiza antes de continuar.'},{status:409});
 if(/platform_reason|platform_confirmation|platform_invalid|platform_recovery_target/.test(msg))return Response.json({error:'Revisa el motivo, la confirmación y que el usuario tenga una cuenta con correo confirmado.'},{status:400});
 if(/company_unavailable/.test(msg))return Response.json({error:'Esta empresa no está disponible. Contacta con soporte.'},{status:423});
 if(/valid=1|write_guards_valid|usage_overlap|usage_immutable|serialization|deadlock/i.test(msg))return Response.json({error:'Los datos cambiaron o la jornada se superpone con otra. Actualiza y revisa el registro.'},{status:409});
 if(/UNIQUE|duplicate/i.test(msg))return Response.json({error:'Ya existe un registro con ese código o referencia.'},{status:409});
 if(/payment_exceeds/i.test(msg))return Response.json({error:'El pago supera el saldo pendiente o el gasto no está aprobado.'},{status:409});
 if(/approved_immutable|invalid_transition/i.test(msg))return Response.json({error:'El registro cambió o ya fue aprobado. Actualiza la página.'},{status:409});
 if(/proof_required/i.test(msg))return Response.json({error:'Adjunta el comprobante o registra una excepción justificada antes de aprobar.'},{status:400});
 if(e instanceof SyntaxError)return Response.json({error:'La solicitud no contiene datos válidos.'},{status:400});
 console.error(APP_NAME+' operation failed:',msg);
 return Response.json({error:'No fue posible guardar el cambio. Inténtalo nuevamente.'},{status:500});
}
export async function loadData(ws:string,a:Actor):Promise<AppData>{
 const [machines,suppliers,expenses,lines,payments,maintenance,plans,readings,files,setting,members,audit,states,assignments,logs,daily]=await Promise.all([
  rows<any>('SELECT m.*,p.file_id photo_id FROM machines m LEFT JOIN machine_photos p ON p.machine_id=m.id WHERE m.workspace=? ORDER BY m.code',ws),
  rows<any>('SELECT * FROM suppliers WHERE workspace=? ORDER BY name',ws),
  rows<any>('SELECT * FROM expenses WHERE workspace=? ORDER BY date DESC,created_at DESC',ws),
  rows<any>('SELECT l.* FROM expense_lines l JOIN expenses e ON e.id=l.expense_id WHERE e.workspace=?',ws),
  rows<any>('SELECT p.* FROM payments p JOIN expenses e ON e.id=p.expense_id WHERE e.workspace=? ORDER BY date DESC',ws),
  rows<any>('SELECT * FROM maintenance WHERE workspace=? ORDER BY coalesce(due_date,scheduled_date,created_at)',ws),
  rows<any>('SELECT * FROM plans WHERE workspace=?',ws),
  rows<any>('SELECT r.* FROM readings r JOIN machines m ON m.id=r.machine_id WHERE m.workspace=? ORDER BY date DESC,value DESC',ws),
  rows<any>("SELECT id,workspace,entity_type,entity_id,name,mime,size,expires FROM files WHERE workspace=? AND entity_type<>'machine_photo' ORDER BY created_at DESC",ws),
  first<{value:string}>('SELECT value FROM settings WHERE workspace=?',ws),
  a.role==='admin'?rows<any>('SELECT id,email,name,role,active FROM members WHERE company_id=? ORDER BY name',a.companyId):Promise.resolve([]),
  a.role==='admin'?rows<any>('SELECT * FROM audit WHERE workspace=? ORDER BY created_at DESC LIMIT 60',ws):Promise.resolve([]),
  rows<{id:string}>('SELECT id FROM alert_states WHERE workspace=? AND user_id=?',ws,a.id),
  rows<Assignment>('SELECT s.* FROM machine_assignments s JOIN machines m ON m.id=s.machine_id WHERE m.workspace=?',ws),
  rows<UsageLog>(`SELECT u.*,m.name author FROM usage_logs u JOIN members m ON m.id=u.member_id
   WHERE u.workspace=? ${a.role==='operator'?'AND u.member_id=?':''} ORDER BY u.date DESC,u.received_at DESC LIMIT 1000`,...a.role==='operator'?[ws,a.memberId]:[ws]),
  rows<UsageDaily>("SELECT machine_id,date,mode,SUM(hours) hours FROM usage_logs WHERE workspace=? AND kind='usage' AND status='accepted' GROUP BY machine_id,date,mode",ws),
 ]);
 const permitted=new Set(assignments.filter(s=>s.member_id===a.memberId&&!s.revoked_at).map(s=>s.machine_id));
 const visibleMachines=a.role==='operator'?machines.filter(m=>permitted.has(m.id)):machines;
 const mids=new Set(visibleMachines.map(m=>m.id));
 return {
  company:{id:a.companyId,name:a.companyName,role:a.role},workspace:ws,
  user:{id:a.id,member_id:a.memberId,name:a.name,email:a.email,role:a.role},
  offline_until:new Date(Date.now()+7*86400000).toISOString(),
  machines:visibleMachines,assignments:a.role==='operator'?assignments.filter(s=>s.member_id===a.memberId):assignments,
  usage_logs:logs,
  usage_daily:daily.filter(d=>mids.has(d.machine_id)),
  suppliers:a.role==='operator'?[]:suppliers,
  expenses:a.role==='operator'?[]:expenses.map(e=>{const ls=lines.filter(l=>l.expense_id===e.id),ps=payments.filter(p=>p.expense_id===e.id);return {...e,lines:ls,payments:ps,total:ls.reduce((t,l)=>t+l.amount_cents,0),paid:ps.reduce((t,p)=>t+p.amount_cents,0)};}),
  maintenance:maintenance.filter(o=>mids.has(o.machine_id)).map(o=>({...o,checklist:JSON.parse(o.checklist),...(a.role==='operator'?{estimate_cents:0}:{})})),
  plans:plans.filter(p=>mids.has(p.machine_id)),readings:readings.filter(r=>mids.has(r.machine_id)),
  files:a.role==='operator'?files.filter(f=>f.entity_type==='machine'&&mids.has(f.entity_id)):files,
  settings:{...DEFAULT_SETTINGS,company:a.companyName,...(setting?JSON.parse(setting.value):{})},
  members,audit,read_alerts:states.map(s=>s.id.replace(`${ws}:${a.id}:`,'')),
 };
}
