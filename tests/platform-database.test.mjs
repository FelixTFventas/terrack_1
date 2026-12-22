import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPostgres,asUser,rootId,userBId,platformId} from './postgres-fixture.mjs';
const db=await createPostgres(),{sql}=db;
let checks=0;
const check=(ok,label)=>{assert.ok(ok,label);checks++;console.log('PASS',label);};
const fail=async(run,pattern,label)=>{await assert.rejects(run,pattern);check(true,label);};
const bootstrap=()=>readFile(new URL('../supabase/bootstrap-superadmin.sql',import.meta.url),'utf8')
 .then(s=>sql.begin(tx=>tx.unsafe(s.replace(/^BEGIN;\r?$/m,'').replace(/^COMMIT;\r?$/m,''))));
const claims=()=>({aal:'aal2',mfa_verified_at:Math.floor(Date.now()/1000)});
const admin=(run,extra=claims())=>asUser(sql,platformId,'platform@example.com',run,'terrack_app',extra);
const owner=run=>asUser(sql,rootId,'root@example.com',run);
const transition=(op,version,confirmation='')=>admin(tx=>tx.unsafe("SELECT private.platform_transition('a',$1,$2,'Motivo de prueba verificado',$3) result",[op,version,confirmation]));
try{
 await fail(bootstrap,/no existe o su correo/,'bootstrap refuses an unknown or unconfirmed UID');
 await sql.unsafe(`INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
  ('${rootId}','root@example.com',now()),('${userBId}','b@example.com',now()),('${platformId}','platform@example.com',now());
  INSERT INTO companies VALUES('a','Empresa A','${rootId}','2026-01-01'),('b','Empresa B','${userBId}','2026-01-01');
  INSERT INTO company_spaces VALUES('a:live','a','live'),('b:live','b','live');
  INSERT INTO members(id,company_id,user_id,email,name,role) VALUES
  ('owner-a','a','${rootId}','root@example.com','Owner A','admin'),('owner-b','b','${userBId}','b@example.com','Owner B','admin');
  INSERT INTO machines(id,workspace,code,name,type,brand,model,year,status,created_at)
  VALUES('machine-a','a:live','A','A','Excavadora','X','X',2026,'available','2026-01-01');`);
 await bootstrap();
 await bootstrap();
 check((await sql`SELECT count(*) n FROM private.platform_admins`)[0].n===1,'bootstrap is idempotent and enrolls only the specified UID');
 await fail(()=>owner(tx=>tx`SELECT * FROM private.platform_admins`),/permission denied/,'company administrator cannot read or self-assign platform roles');
 await fail(()=>owner(tx=>tx`SELECT private.platform_companies('','all',0)`),/platform_forbidden/,'normal company administrator has no global metadata access');
 await fail(()=>admin(tx=>tx`SELECT private.platform_companies('','all',0)`,{aal:'aal1'}),/platform_mfa_required/,'first-factor-only session cannot enter the console');
 await fail(()=>admin(tx=>tx`SELECT private.platform_companies('','all',0)`),/platform_mfa_required/,'AAL2 also requires a currently verified TOTP factor');
 await sql.unsafe(`INSERT INTO auth.mfa_factors VALUES(gen_random_uuid(),'${platformId}','totp','verified')`);
 await fail(()=>admin(tx=>tx`SELECT private.platform_companies('','all',0)`,{aal:'aal2',mfa_verified_at:Math.floor(Date.now()/1000)-901}),/platform_mfa_required/,'old MFA authentication cannot perform platform work');
 const listing=(await admin(tx=>tx`SELECT private.platform_companies('','all',0) result`))[0].result;
 check(listing.total===2&&listing.items.length===2,'fresh MFA can list company management metadata');
 check(!JSON.stringify(listing).includes('password')&&!JSON.stringify(listing).includes('object_key'),'global listing contains no credentials or object paths');
 check((await admin(tx=>tx`SELECT * FROM machines`)).length===0,'superadmin still cannot read operational tenant tables');
 await sql.unsafe(`INSERT INTO members(id,company_id,user_id,email,name,role) VALUES('accidental','a','${platformId}','platform@example.com','Accidental','admin')`);
 check((await admin(tx=>tx`SELECT * FROM machines`)).length===0,'even an accidental tenant membership does not grant operational access to the exclusive superadmin');
 const exclusiveStorage=await asUser(sql,platformId,'platform@example.com',tx=>tx`SELECT private.storage_write('a:live') allowed`,'authenticated');
 check(!exclusiveStorage[0].allowed,'exclusive superadmin cannot access tenant Storage through an accidental membership');
 await sql`DELETE FROM members WHERE id='accidental'`;
 await fail(()=>admin(tx=>tx.unsafe(`INSERT INTO companies VALUES('forbidden','Bad','${platformId}','2026-01-01')`)),/row-level security/,'exclusive platform account cannot create its own tenant');
 await transition('suspend',0);
 check((await owner(tx=>tx`SELECT * FROM machines`)).length===0,'suspension blocks tenant reads at the RLS layer');
 const ownCompanies=await owner(tx=>tx`SELECT * FROM private.my_companies()`);
 check(ownCompanies[0].status==='suspended','suspended members can see management status for their own company only');
 await fail(()=>owner(tx=>tx`UPDATE machines SET name='changed' WHERE id='machine-a' RETURNING id`).then(r=>{if(!r.length)throw new Error('blocked');}),/blocked/,'suspended owner cannot write operational data');
 await fail(()=>owner(tx=>tx`SELECT private.lock_company_access('a')`),/company_unavailable/,'in-flight tenant authorization rejects suspended companies');
 const storage=await asUser(sql,rootId,'root@example.com',tx=>tx`SELECT private.storage_write('a:live') allowed`,'authenticated');
 check(storage[0].allowed===false,'suspension blocks direct Storage access');
 await fail(()=>transition('reactivate',0),/platform_stale/,'stale version cannot overwrite a newer platform action');
 await transition('reactivate',1);
 check((await owner(tx=>tx`SELECT * FROM machines`)).length===1,'reactivation restores tenant access without changing membership');
 await fail(()=>transition('trash',2,'wrong'),/platform_confirmation/,'trash requires the exact company name');
 await transition('suspend',2);
 await transition('trash',3,'Empresa A');
 check((await sql`SELECT count(*) n FROM machines`)[0].n===1,'trash preserves operational records');
 check((await sql`SELECT retention_until>now()+interval '29 days' good FROM private.company_controls WHERE company_id='a'`)[0].good,'trash records a minimum thirty-day retention');
 await transition('restore',4);
 check((await sql`SELECT status FROM private.company_controls WHERE company_id='a'`)[0].status==='suspended','restoring a previously suspended company does not silently reactivate it');
 await transition('reactivate',5);
 const reserves=await Promise.all([
  admin(tx=>tx.unsafe("SELECT private.platform_reserve_recovery('a','owner-a',$1,'Solicitud validada por soporte') result",['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'])),
  admin(tx=>tx.unsafe("SELECT private.platform_reserve_recovery('a','owner-a',$1,'Solicitud validada por soporte') result",['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'])),
 ]);
 check(reserves.filter(r=>r[0].result.dispatch).length===1,'simultaneous recovery retries reserve only one email dispatch');
 await fail(()=>admin(tx=>tx`SELECT private.platform_reserve_recovery('a','owner-b',gen_random_uuid(),'Solicitud validada por soporte')`),/platform_recovery_target/,'recovery recipient must be a verified member of the selected company');
 await fail(()=>admin(tx=>tx`SELECT private.platform_reserve_recovery('a','owner-a',gen_random_uuid(),'Solicitud validada por soporte')`),/platform_rate_limit/,'recovery is rate-limited by target account');
 await admin(tx=>tx`SELECT private.platform_finish_recovery('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false)`);
 check((await sql`SELECT status FROM private.recovery_requests`)[0].status==='unconfirmed','unconfirmed mail delivery remains durably audited');
 const audit=(await admin(tx=>tx`SELECT private.platform_audit_list(NULL,0) result`))[0].result;
 check(audit.items.some(a=>a.action==='suspend')&&audit.items.some(a=>a.action==='recovery_unconfirmed'),'audit records lifecycle changes and recovery results');
 await fail(()=>admin(tx=>tx`DELETE FROM private.platform_audit`),/permission denied/,'even the platform application cannot rewrite audit history');
 const other=await asUser(sql,userBId,'b@example.com',tx=>tx`SELECT * FROM private.my_companies()`);
 check(other.length===1&&other[0].id==='b'&&other[0].status==='active','another company remains independent throughout the lifecycle changes');
 await sql`UPDATE members SET active=0 WHERE id='owner-b'`;
 const revokedCreator=await asUser(sql,userBId,'b@example.com',tx=>tx`SELECT * FROM company_spaces`);
 check(!revokedCreator.length,'a deactivated creator does not retain a hidden RLS ownership bypass after onboarding');
 // Lifecycle writes must wait until existing tenant transactions have finished.
 let release,lockedResolve;
 const held=new Promise(resolve=>{release=resolve;}),locked=new Promise(resolve=>{lockedResolve=resolve;});
 const transaction=owner(async tx=>{await tx`SELECT private.lock_company_access('a')`;lockedResolve();await held;});
 await locked;
 let finished=false;
 const suspension=transition('suspend',6).then(()=>{finished=true;});
 // Observe the lock through PostgreSQL, rather than relying on timing.
 await sql`SELECT count(*) n FROM pg_locks WHERE NOT granted`;
 check(!finished,'suspension cannot commit while an authorized tenant transaction holds its shared lifecycle lock');
 release();await transaction;await suspension;
 check((await sql`SELECT status FROM private.company_controls WHERE company_id='a'`)[0].status==='suspended','suspension completes after the tenant transaction');
 console.log(`Completed ${checks} platform PostgreSQL checks.`);
}finally{await db.dispose();}
