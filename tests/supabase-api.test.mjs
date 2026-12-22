import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp,rootIdentity,identityFor,users} from './supabase-fixture.mjs';
const fixture=await createApp(),{mf,db,objects}=fixture;
let checks=0,company='';
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const earlier=n=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
function check(value,label){assert.ok(value,label);checks++;console.log('PASS',label);}
async function req(url,body,headers={},raw=false){
 if(raw&&body instanceof FormData){
  const serialized=new Request('http://app.test'+url,{method:'POST',body});
  headers={...headers,'content-type':serialized.headers.get('content-type')};body=await serialized.arrayBuffer();
 }
 const r=await mf.dispatchFetch('http://app.test'+url,{method:body?'POST':'GET',headers:{...rootIdentity,...company?{'x-company-id':company}:{},...body&&!raw?{'content-type':'application/json'}:{},...headers},...body?{body:raw?body:JSON.stringify(body)}:{}});
 const type=r.headers.get('content-type')||'';
 return {status:r.status,data:type.includes('application/json')?await r.json():new Uint8Array(await r.arrayBuffer())};
}
async function action(action,payload,status=200,workspace='live',headers={}){
 const r=await req('/api/action',{action,payload,workspace},headers);
 assert.equal(r.status,status,action+': '+JSON.stringify(r.data));check(true,action+' HTTP '+status);return r.data;
}
async function data(mode='live',headers={}){const r=await req('/api/data?workspace='+mode,null,headers);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;}
const input=(machine,mode='manual',date=earlier(2),extra={})=>({
 id:randomUUID(),machine_id:machine,kind:'usage',mode,date,
 started_at:date+'T12:00:00.000Z',ended_at:date+'T21:00:00.000Z',pause_minutes:60,
 meter_start:null,meter_end:null,meter_segment:0,declared_hours:null,location:'Obra de prueba',notes:'Trabajo de prueba',severity:'normal',client_created_at:new Date().toISOString(),...extra,
});
async function sync(items,headers={}){
 const r=await req('/api/sync',{workspace:'live',items},headers);assert.equal(r.status,200,JSON.stringify(r.data));return r.data.results;
}
try{
 const anonymous=await mf.dispatchFetch('http://app.test/api/companies');check(anonymous.status===401,'production rejects anonymous access (HTTP '+anonymous.status+')');
 const spoofed=await mf.dispatchFetch('http://app.test/api/companies',{headers:{'oai-authenticated-user-id':'root-test','oai-authenticated-user-email':'root@example.com'}});
 check(spoofed.status===401,'production rejects legacy identity headers without a verified Supabase session');
 const invalidCookie=await mf.dispatchFetch('http://app.test/api/companies',{headers:{cookie:'sb-127-auth-token=base64-invalid'}});
 check(invalidCookie.status===401,'malformed session cookies cannot authorize a request');
 const invalidCallback=await mf.dispatchFetch('http://app.test/auth/callback?next=//untrusted.example',{redirect:'manual'});
 check(invalidCallback.status===307&&invalidCallback.headers.get('location')===fixture.origin+'/login?error=link','failed callback stays on the browser-facing application origin');
 const confirmed=await mf.dispatchFetch('http://app.test/auth/confirm?token_hash=fixture-confirm&type=email',{redirect:'manual'});
 check(confirmed.status===307&&confirmed.headers.get('location')===fixture.origin+'/'&&confirmed.headers.has('set-cookie'),'email confirmation writes a session cookie before redirecting');
 const recovery=await mf.dispatchFetch('http://app.test/auth/confirm?token_hash=fixture-confirm&type=recovery',{redirect:'manual'});
 check(recovery.headers.get('location')===fixture.origin+'/login?mode=update','recovery confirmation opens password update, not an arbitrary destination');
 const signout=await mf.dispatchFetch('http://app.test/auth/signout',{method:'POST',headers:{...rootIdentity,origin:fixture.origin},redirect:'manual'});
 check(signout.status===303&&signout.headers.get('location')===fixture.origin+'/login'&&signout.headers.get('set-cookie')?.includes('Max-Age=0'),'signout is POST-only and clears session cookies');
 const unsafeSignout=await mf.dispatchFetch('http://app.test/auth/signout',{method:'POST',headers:{...rootIdentity,origin:'https://untrusted.example'},redirect:'manual'});
 check(unsafeSignout.status===403,'cross-origin signout is rejected');
 const initial=await req('/api/companies');check(initial.data.companies.length===0,'new users do not become global administrators');
 const created=await req('/api/companies',{name:'Empresa A'});assert.equal(created.status,201);company=created.data.id;
 check((await data()).machines.length===0,'new company starts with an empty operation');
 const demo=await data('demo');check(demo.machines.length===8,'demo is private and separate from live');
 check(demo.machines.every(m=>m.workspace===company+':demo'),'demo fixtures are scoped to their company');
 const m=(await action('save_machine',{code:'QA-METER',name:'Measured machine',type:'Excavadora',brand:'Test',model:'T1',year:2026,status:'available',operator:'Repeated name',hours:1000,km:100,usage_mode:'meter'})).id;
 const manual=(await action('save_machine',{code:'QA-MANUAL',name:'Manual machine',type:'Compactador',brand:'Test',model:'T2',year:2026,status:'available',hours:100,usage_mode:'manual'})).id;
 const supplier=(await action('save_supplier',{name:'Proveedor A'})).id;
 const expenseInput={supplier_id:supplier,date:day,reference:'QA-001',description:'Invoice split across two machines',lines:[{machine_id:m,category:'Repuestos',amount:'100.01'},{machine_id:manual,category:'Combustible',amount:'49.99'}]};
 const expense=(await action('save_expense',expenseInput)).id;
 await action('save_expense',expenseInput,409);
 await action('transition_expense',{id:expense,status:'pending'});
 await action('transition_expense',{id:expense,status:'approved'},400);
 await action('transition_expense',{id:expense,status:'approved',exception_reason:'Comprobante pendiente justificado'});
 await action('pay_expense',{id:expense,date:day,amount:'50',method:'Transferencia'});
 await action('pay_expense',{id:expense,date:day,amount:'100.01',method:'Transferencia'},409);
 await action('pay_expense',{id:expense,date:day,amount:'100',method:'Transferencia'});
 await action('save_expense',{...expenseInput,id:expense},409);
 let d=await data();check(d.expenses[0].total===15000&&d.expenses[0].paid===15000,'expense totals are unchanged by partial payments');
 const userB=identityFor(users.ownerB);
 const companyB=(await req('/api/companies',{name:'Empresa B'},userB)).data.id;
 const b={...userB,'x-company-id':companyB};
 check((await data('live',b)).machines.length===0,'another company cannot see A machines');
 check((await req('/api/data?workspace=live',null,{...userB,'x-company-id':company})).status===403,'uninvited company selection is rejected');
 await action('save_machine',{id:m,code:'HACK',name:'Wrong company',type:'Excavadora',brand:'Test',model:'T',year:2026,status:'available'},404,'live',b);
 await action('save_expense',expenseInput,404,'live',b);
 await action('save_member',{email:'operator@example.com',name:'Repeated name',role:'operator'});
 await action('save_member',{email:'other@example.com',name:'Repeated name',role:'operator'});
 d=await data();const member=d.members.find(m=>m.email==='operator@example.com'),otherMember=d.members.find(m=>m.email==='other@example.com');
 await action('assign_machine',{machine_id:m,member_id:member.id,active:true});
 await action('assign_machine',{machine_id:manual,member_id:member.id,active:true});
 const operator=identityFor(users.operator);
 const otherOperator=identityFor(users.other);
 const limited=await data('live',operator);
 check(limited.machines.length===2&&limited.expenses.length===0&&limited.members.length===0,'operator sees assigned machines and no financial directory');
 check((await data('live',otherOperator)).machines.length===0,'duplicate names never grant access');
 await action('pay_expense',{id:expense,date:day,amount:'1',method:'Transferencia'},403,'live',operator);
 await action('record_reading',{machine_id:m,kind:'hours',value:1010,date:day},403,'live',operator);
 const job=input(manual);
 check((await sync([job],operator))[0].status==='accepted','operator can send a manual shift');
 check((await sync([job],operator))[0].status==='accepted','resending an acknowledged shift is idempotent');
 d=await data();check(d.machines.find(x=>x.id===manual).hours===108,'manual pauses deducted and hours counted exactly once');
 const changed=await sync([{...job,notes:'Changed payload'}],operator);check(changed[0].status==='invalid','reusing an id cannot change a stored record');
 const duplicate=await sync([input(manual)],operator);check(duplicate[0].status==='review','overlapping shifts are retained for review without accumulating');
 d=await data();check(d.machines.find(x=>x.id===manual).hours===108,'review records do not modify accumulated hours');
 const retried=input(manual,'manual',earlier(5));
 const retriedResults=(await Promise.all([sync([retried],operator),sync([retried],operator)])).flat();
 check(retriedResults.every(r=>r.status==='accepted')&&(await db.prepare('SELECT count(*) n FROM usage_logs WHERE id=?').bind(retried.id).first()).n===1,'simultaneous retries of a new id acknowledge the same durable record');
 const measured=input(m,'meter',earlier(2),{meter_start:1000,meter_end:1007,pause_minutes:0});
 check((await sync([measured],operator))[0].status==='accepted','meter shift uses the measured difference');
 d=await data();check(d.machines.find(x=>x.id===m).hours===1007,'meter usage updates the lifetime counter');
 const direct=input(manual,'manual',earlier(3),{started_at:null,ended_at:null,pause_minutes:0,declared_hours:3,notes:'Registro directo justificado'});
 check((await sync([direct],operator))[0].status==='review','direct hours require administrator review');
 let review=await req('/api/usage/review',{workspace:'live',id:direct.id,decision:'accept',reason:'Verificado con el responsable'});
 check(review.status===200,'administrator can validate justified direct hours');
 review=await req('/api/usage/review',{workspace:'live',id:direct.id,decision:'accept',reason:'Intento repetido'});
 check(review.status===409,'review cannot be applied twice');
 const concurrent=[input(manual,'manual',earlier(4)),input(manual,'manual',earlier(4))];
 const results=(await Promise.all(concurrent.map(i=>sync([i],operator)))).flat();
 check(results.filter(i=>i.status==='accepted').length===1&&results.filter(i=>i.status==='review').length===1,'simultaneous overlapping shifts accumulate only once');
 await action('assign_machine',{machine_id:manual,member_id:member.id,active:false});
 const revoked=input(manual,'manual',earlier(1));
 check((await sync([revoked],operator))[0].status==='review','offline record after assignment revocation is preserved for review');
 check(!(await data('live',operator)).machines.some(x=>x.id===manual),'revoked machine is no longer visible');
 const unknown=(await sync([input(m)],otherOperator))[0];check(unknown.status==='blocked','never-assigned operator cannot create records for a machine');
 const fault=input(m,'fault',earlier(1),{kind:'fault',severity:'high',notes:'Pérdida importante de aceite',started_at:null,ended_at:null});
 check((await sync([fault],operator))[0].status==='accepted','fault uses the same durable synchronization flow');
 await sync([fault],operator);
 d=await data();check(d.maintenance.filter(o=>o.id==='fault-'+fault.id).length===1&&d.machines.find(x=>x.id===m).status==='stopped','high priority fault creates one repair and stops the machine');
 const service=(await action('save_maintenance',{machine_id:m,title:'Recurring preventive service',type:'preventive',priority:'normal',due_date:day,due_hours:1100,interval_days:30,interval_hours:100,tasks:['Inspect','Verify']})).id;
 await action('start_maintenance',{id:service});d=await data();const order=d.maintenance.find(x=>x.id===service);
 await action('complete_maintenance',{id:service,final_hours:1010,final_km:110,notes:'Servicio verificado',completed_tasks:order.checklist.map(t=>t.id)});
 d=await data();check(d.maintenance.filter(o=>o.plan_id===order.plan_id&&o.id!==service).length===1,'maintenance recurrence remains transactional');
 await action('record_reading',{machine_id:m,kind:'hours',value:0,date:day,replacement:true,old_final:1020});
 await action('record_reading',{machine_id:m,kind:'hours',value:5,date:day});
 d=await data();check(d.machines.find(x=>x.id===m).hours===1025,'meter replacement preserves accumulated usage');
 const stale=input(m,'meter',earlier(1),{meter_start:1010,meter_end:1012,pause_minutes:0});
 check((await sync([stale],operator))[0].status==='review','offline reading from a replaced meter requires review');
 const guardMachine=await db.prepare('SELECT id,revision FROM machines WHERE id=?').bind(m).first();
 await db.prepare('UPDATE machines SET hours=hours+1 WHERE id=?').bind(m).run();
 let guarded=false;
 try{await db.batch([
  db.prepare('INSERT INTO write_guards(id,valid) SELECT ?,revision=? FROM machines WHERE id=?').bind('stale-test',guardMachine.revision,m),
  db.prepare('UPDATE machines SET hours=1 WHERE id=?').bind(m),
 ]);}catch{guarded=true;}
 check(guarded&&(await db.prepare('SELECT hours FROM machines WHERE id=?').bind(m).first()).hours===1026,'stale write rolls back the complete batch');
 const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7S8AAAAASUVORK5CYII=','base64');
 const form=new FormData();form.set('workspace','live');form.set('entity_type','expense');form.set('entity_id',expense);form.set('file',new File([pixel],'receipt.png',{type:'image/png'}));
 const upload=await req('/api/files',form,{},true);check(upload.status===200,'company evidence upload succeeds');
 const bytes=await req('/api/files/'+upload.data.id);check(bytes.status===200&&Buffer.from(bytes.data).equals(pixel),'private evidence is downloaded unchanged');
 check((await req('/api/files/'+upload.data.id,null,operator)).status===403,'operator cannot download financial evidence');
 check((await req('/api/files/'+upload.data.id,null,b)).status===404,'other company cannot download evidence by id');
 const photoForm=(uploadId,expected='',image=pixel,machine=m)=>{
  const form=new FormData();form.set('workspace','live');form.set('upload_id',uploadId);form.set('expected_photo_id',expected);
  form.set('file',new File([image],'machine.png',{type:'image/png'}));
  return {url:'/api/machines/'+machine+'/photo',form};
 };
 const putPhoto=async(uploadId,expected='',image=pixel,headers={},machine=m)=>{
  const {url,form}=photoForm(uploadId,expected,image,machine);
  return req(url,form,headers,true);
 };
 const photoId=randomUUID();
 let photo=await putPhoto(photoId);
 check(photo.status===200&&(await data()).machines.find(x=>x.id===m).photo_id===photoId,'primary machine photo is stored separately from documents');
 check((await putPhoto(photoId)).status===200,'retrying the same photo upload is idempotent');
 check((await req('/api/files/'+photoId,null,operator)).status===200,'assigned operator can view the machine photo');
 check((await req('/api/files/'+photoId,null,otherOperator)).status===403,'unassigned operator cannot view the machine photo');
 check((await req('/api/files/'+photoId,null,b)).status===404,'another company cannot view a photo by id');
 check((await putPhoto(randomUUID(),photoId,pixel,operator)).status===403,'operator cannot replace the photo');
 check((await putPhoto(randomUUID(),'',pixel,b)).status===404,'another company cannot upload a photo to this machine');
 check((await putPhoto(randomUUID(),photoId,Buffer.from('<svg onload="alert(1)"/>'))).status===400,'photo upload rejects disguised SVG content');
 check((await putPhoto(randomUUID(),photoId,Buffer.from('%PDF-1.7'))).status===400,'documents cannot be uploaded as primary photos');
 check((await putPhoto(randomUUID(),photoId,Buffer.alloc(4*1024*1024+1))).status===400,'photo upload enforces the 4 MB limit');
 check((await putPhoto(randomUUID(),randomUUID())).status===409,'stale photo changes cannot overwrite a newer image');
 const previousObject=(await db.prepare('SELECT object_key FROM files WHERE id=?').bind(photoId).first()).object_key;
 const replacement=randomUUID();
 check((await putPhoto(replacement,photoId)).status===200,'administrator can replace a machine photo');
 check((await req('/api/files/'+photoId)).status===404&&!objects.has(previousObject),'replacing a photo removes its old metadata and storage object after commit');
 async function removePhoto(expected,headers={}){
  const response=await mf.dispatchFetch('http://app.test/api/machines/'+m+'/photo',{method:'DELETE',headers:{...rootIdentity,'x-company-id':company,'content-type':'application/json',...headers},body:JSON.stringify({workspace:'live',expected_photo_id:expected})});
  return response.status;
 }
 check(await removePhoto(photoId)===409,'stale removal cannot delete a newer photo');
 check(await removePhoto(replacement,operator)===403,'operator cannot remove a machine photo');
 check(await removePhoto(replacement)===200&&(await data()).machines.find(x=>x.id===m).photo_id===null,'removing a photo restores the no-photo machine state');
 const samePhoto=randomUUID();
 const samePhotoResults=await Promise.all([putPhoto(samePhoto),putPhoto(samePhoto)]);
 check(samePhotoResults.every(r=>r.status===200)&&(await req('/api/files/'+samePhoto)).status===200,'simultaneous retries preserve the winning photo object');
 const competing=[randomUUID(),randomUUID()];
 const competingResults=await Promise.all(competing.map(id=>putPhoto(id,samePhoto)));
 check(competingResults.filter(r=>r.status===200).length===1&&competingResults.filter(r=>r.status===409).length===1,'concurrent photo replacements accept exactly one expected version');
 check(!(await data()).files.some(f=>f.entity_type==='machine_photo'),'primary photos are not listed as attached documents');
 await action('save_supplier',{name:'Invalid origin'},403,'live',{'origin':'https://untrusted.example'});
 const companyCMembership=(await req('/api/companies',{name:'Empresa C'})).data.id;
 check((await req('/api/data?workspace=live',null,{'x-company-id':companyCMembership})).status===200,'one identity can belong to multiple isolated companies');
 check((await req('/api/companies')).data.companies.length===2,'company selector lists only memberships of the current identity');
 const concurrentDemo=await Promise.all([data('demo',{'x-company-id':companyCMembership}),data('demo',{'x-company-id':companyCMembership})]);
 check(concurrentDemo.every(d=>d.machines.length===8)&&!concurrentDemo[0].machines.some(m=>demo.machines.some(a=>a.id===m.id)),'concurrent demo initialization is safe and uses independent company ids');
 console.log('Completed '+checks+' Next.js/Supabase API checks (local Auth/Storage fixture, real PostgreSQL).');
}catch(e){console.error(fixture.logs());throw e;}finally{await mf.dispose();}
