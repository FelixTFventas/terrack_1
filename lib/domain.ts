export const CATEGORIES = ['Combustible','Lubricantes','Repuestos','Reparaciones','Mantenimiento preventivo','Seguros','Transporte','Otros'];
export const MACHINE_TYPES = ['Excavadora','Retroexcavadora','Bulldozer','Cargador','Motoniveladora','Compactador','Otro'];
export const MACHINE_STATES = ['working','available','maintenance','stopped','retired'];
export const STATUS_LABEL:Record<string,string> = {working:'En operación',available:'Disponible',maintenance:'En mantenimiento',stopped:'Fuera de servicio',retired:'Retirada',draft:'Borrador',pending:'Por aprobar',approved:'Aprobado',returned:'Devuelto',void:'Anulado',scheduled:'Programado',in_progress:'En proceso',completed:'Completado',cancelled:'Cancelado',preventive:'Preventivo',corrective:'Correctivo',high:'Alta',normal:'Normal',low:'Baja',paid:'Pagado',partial:'Pago parcial',unpaid:'Por pagar'};
export type Machine={id:string;workspace:string;code:string;name:string;type:string;brand:string;model:string;serial:string;year:number;status:string;location:string;operator:string;usage_mode:'meter'|'manual';photo_id:string|null;revision:number;hours:number;km:number;hours_offset:number;km_offset:number;hours_segment:number;km_segment:number;last_reading:string|null;last_km_reading:string|null;notes:string;created_at:string};
export type Supplier={id:string;workspace:string;name:string;tax_id:string;contact:string;phone:string;email:string;address:string;services:string;notes:string;active:number;created_at:string};
export type Line={id:string;expense_id:string;machine_id:string;maintenance_id:string|null;category:string;description:string;amount_cents:number;quantity:number|null;unit:string};
export type Payment={id:string;expense_id:string;date:string;amount_cents:number;method:string;reference:string};
export type Expense={id:string;workspace:string;supplier_id:string;date:string;due_date:string|null;reference:string;description:string;status:string;exception_reason:string;return_reason:string;created_at:string;created_by:string;approved_at:string|null;lines:Line[];payments:Payment[];total:number;paid:number};
export type Plan={id:string;workspace:string;machine_id:string;title:string;interval_days:number|null;interval_hours:number|null;interval_km:number|null;active:number};
export type Task={id:string;title:string;done:boolean};
export type Maintenance={id:string;workspace:string;machine_id:string;plan_id:string|null;supplier_id:string|null;title:string;type:string;system:string;priority:string;responsible:string;status:string;due_date:string|null;due_hours:number|null;due_km:number|null;scheduled_date:string|null;started_at:string|null;completed_at:string|null;completed_hours:number|null;completed_km:number|null;notes:string;checklist:Task[];estimate_cents:number;created_at:string};
export type Reading={id:string;machine_id:string;kind:string;raw_value:number;value:number;segment:number;date:string;author:string;note:string};
export type Attachment={id:string;workspace:string;entity_type:string;entity_id:string;name:string;mime:string;size:number;expires:string|null};
export type Settings={company:string;tax_id:string;email:string;phone:string;lead_days:number;lead_hours:number;lead_km:number;stale_days:number};
export const DEFAULT_SETTINGS:Settings={company:'Mi empresa',tax_id:'',email:'',phone:'',lead_days:15,lead_hours:50,lead_km:500,stale_days:7};
export type Member={id:string;email:string;name:string;role:string;active:number};
export type Company={id:string;name:string;role:string;status?:'active'|'suspended'|'trashed'};
export type Assignment={id:string;machine_id:string;member_id:string;assigned_at:string;revoked_at:string|null};
export type UsageLog={id:string;machine_id:string;member_id:string;author:string;kind:'usage'|'fault';mode:'meter'|'manual'|'fault';date:string;started_at:string|null;ended_at:string|null;pause_minutes:number;meter_start:number|null;meter_end:number|null;hours:number;location:string;notes:string;severity:string;client_created_at:string;received_at:string;status:'accepted'|'review'|'rejected';review_reason:string;reviewed_by:string|null;reviewed_at:string|null};
export type UsageDaily={machine_id:string;date:string;mode:string;hours:number};
export type AppData={company:Company;assignments:Assignment[];usage_logs:UsageLog[];usage_daily:UsageDaily[];offline_until:string;machines:Machine[];suppliers:Supplier[];expenses:Expense[];maintenance:Maintenance[];plans:Plan[];readings:Reading[];files:Attachment[];settings:Settings;members:Member[];audit:{id:string;actor:string;action:string;entity_id:string;details:string;created_at:string}[];read_alerts:string[];user:{id:string;member_id:string;name:string;email:string;role:string};workspace:string};
export type Alert={id:string;title:string;detail:string;severity:'danger'|'warning'|'info';page:string;entity_id?:string};
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function dateAdd(value:string,days:number){const d=new Date(value.slice(0,10)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function daysBetween(from:string,to:string){return Math.round((Date.parse(to.slice(0,10)+'T12:00:00Z')-Date.parse(from.slice(0,10)+'T12:00:00Z'))/86400000);}
export function parseMoney(value:string|number):number { const s=String(value).trim();if(!/^\d{1,12}(\.\d{1,2})?$/.test(s))throw new Error('Escribe un valor positivo con máximo dos decimales.'); const [a,b='']=s.split('.');const n=Number(a)*100+Number(b.padEnd(2,'0'));if(!Number.isSafeInteger(n)||n<=0)throw new Error('El valor debe ser mayor que cero.');return n; }
export const money=(cents:number,compact=false)=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0,...(compact?{notation:'compact' as const,maximumFractionDigits:1}:{})}).format(cents/100);
export const number=(n:number)=>new Intl.NumberFormat('es-CO',{maximumFractionDigits:1}).format(n);
export const dateLabel=(s:string|null,short=false)=>s?new Intl.DateTimeFormat('es-CO',{day:'numeric',month:short?'short':'long',...(!short?{year:'numeric' as const}:{})}).format(new Date(s.slice(0,10)+'T12:00:00Z')):'Sin fecha';
export function maintenanceState(o:Maintenance,m:Machine|undefined,s:Settings,now=today()):'done'|'overdue'|'soon'|'scheduled'|'unknown'{
 if(o.status==='completed'||o.status==='cancelled')return 'done';
 const day=o.due_date?daysBetween(now,o.due_date):null;
 if((day!==null&&day<0)||(o.due_hours!==null&&m&&m.hours>=o.due_hours)||(o.due_km!==null&&m&&m.km>=o.due_km))return 'overdue';
 if((day!==null&&day<=s.lead_days)||(o.due_hours!==null&&m&&o.due_hours-m.hours<=s.lead_hours)||(o.due_km!==null&&m&&o.due_km-m.km<=s.lead_km))return 'soon';
 if((o.due_hours!==null&&(!m?.last_reading||daysBetween(m.last_reading,now)>s.stale_days))||(o.due_km!==null&&(!m?.last_km_reading||daysBetween(m.last_km_reading,now)>s.stale_days)))return 'unknown';
 return 'scheduled';
}
export function maintenanceOnTime(o:Maintenance):boolean|null { if(o.status!=='completed'||!o.completed_at)return null; const completedDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(o.completed_at));if(o.due_date&&completedDate>o.due_date)return false;if(o.due_hours!==null&&(o.completed_hours===null||o.completed_hours>o.due_hours))return o.completed_hours===null?null:false;if(o.due_km!==null&&(o.completed_km===null||o.completed_km>o.due_km))return o.completed_km===null?null:false;return true; }
export function alertsFor(d:AppData):Alert[]{const now=today();const a:Alert[]=[];for(const o of d.maintenance){const m=d.machines.find(m=>m.id===o.machine_id);const st=maintenanceState(o,m,d.settings,now);if(st==='unknown')a.push({id:'u-'+o.id,title:'Lectura pendiente para mantenimiento',detail:`${m?.code??''} · Actualiza los contadores para evaluar ${o.title}`,severity:'info',page:'machines',entity_id:o.machine_id});if(st==='overdue'||st==='soon')a.push({id:'m-'+o.id,title:st==='overdue'?'Mantenimiento vencido':'Mantenimiento próximo',detail:`${m?.code??''} · ${o.title}`,severity:st==='overdue'?'danger':'warning',page:'maintenance',entity_id:o.id});}for(const m of d.machines){if(m.status!=='retired'&&(!m.last_reading||daysBetween(m.last_reading,now)>d.settings.stale_days))a.push({id:'r-'+m.id,title:'Actualiza el horómetro',detail:`${m.code} · ${m.last_reading?'Última lectura: '+dateLabel(m.last_reading,true):'Sin lecturas registradas'}`,severity:'info',page:'machines',entity_id:m.id});if(m.status==='stopped')a.push({id:'f-'+m.id,title:'Máquina fuera de servicio',detail:`${m.code} · ${m.name}`,severity:'danger',page:'machines',entity_id:m.id});}for(const e of d.expenses){if(e.status==='approved'&&e.due_date&&e.total>e.paid&&daysBetween(now,e.due_date)<=7)a.push({id:'p-'+e.id,title:e.due_date<now?'Pago vencido':'Pago próximo',detail:`${e.reference||'Sin referencia'} · ${money(e.total-e.paid)}`,severity:e.due_date<now?'danger':'warning',page:'expenses',entity_id:e.id});}for(const f of d.files){if(f.expires&&daysBetween(now,f.expires)<=30)a.push({id:'d-'+f.id,title:f.expires<now?'Documento vencido':'Documento por vencer',detail:`${f.name} · ${dateLabel(f.expires,true)}`,severity:f.expires<now?'danger':'warning',page:'machines',entity_id:f.entity_id});}return a.sort((x,y)=>({danger:0,warning:1,info:2}[x.severity]-{danger:0,warning:1,info:2}[y.severity]));}
export function csvText(rows:unknown[][]){return '\ufeff'+rows.map(r=>r.map(v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(';')).join('\r\n');}
export function machineUsage(d:Pick<AppData,'usage_daily'|'readings'>,machineId:string,from:string,to:string) {
 const days=d.usage_daily.filter(r=>r.machine_id===machineId&&r.date>=from&&r.date<=to);
 if(days.length){
  const modes=new Set(days.map(r=>r.mode));
  return {hours:days.reduce((sum,r)=>sum+r.hours,0),estimated:false,quality:modes.size>1?'Jornadas medidas y declaradas':modes.has('manual')?'Jornadas declaradas':'Jornadas medidas'};
 }
 const rs=d.readings.filter(r=>r.machine_id===machineId&&r.kind==='hours');
 const latest=(limit:string)=>rs.filter(r=>r.date<=limit).sort((a,b)=>b.date.localeCompare(a.date)||b.value-a.value)[0];
 const end=latest(to),start=latest(from);
 const hours=end&&start?Math.max(0,end.value-start.value):0;
 return {hours,estimated:true,quality:hours?'Estimación entre lecturas':'Faltan jornadas o lecturas'};
}
