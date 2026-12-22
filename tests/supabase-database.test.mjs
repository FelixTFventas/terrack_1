import assert from 'node:assert/strict';
import {createPostgres,asUser,rootId,userBId,operatorId} from './postgres-fixture.mjs';
import {postgresSql,postgresArgs} from '../lib/postgres-sql.ts';
const db=await createPostgres(),{sql}=db;
let checks=0;
const check=(value,label)=>{assert.ok(value,label);console.log('PASS',label);checks++;};
const fails=async(run,pattern,label)=>{await assert.rejects(run,pattern);check(true,label);};
try{
 await sql.unsafe(`
  INSERT INTO companies VALUES('a','A','${rootId}','2026-01-01'),('b','B','${userBId}','2026-01-01');
  INSERT INTO company_spaces VALUES('a:live','a','live'),('b:live','b','live');
  INSERT INTO members(id,company_id,user_id,email,name,role) VALUES
   ('ma','a','${rootId}','root@example.com','Owner','admin'),
   ('mb','b','${userBId}','b@example.com','B','admin'),
   ('mo','a','${operatorId}','operator@example.com','Operator','operator');
  INSERT INTO machines(id,workspace,code,name,type,brand,model,year,status,created_at) VALUES
   ('m','a:live','A1','A','Excavadora','X','X',2026,'available','2026-01-01'),
   ('n','b:live','B1','B','Excavadora','X','X',2026,'available','2026-01-01');
  INSERT INTO suppliers(id,workspace,name,created_at) VALUES('s','a:live','S','2026-01-01');
  INSERT INTO expenses(id,workspace,supplier_id,date,description,status,created_at,created_by,exception_reason)
   VALUES('e','a:live','s','2026-01-01','Expense','draft','2026-01-01','Owner','Test exception');
  INSERT INTO expense_lines(id,expense_id,machine_id,category,amount_cents) VALUES('l','e','m','Repuestos',10000);
 `);
 await asUser(sql,rootId,'root@example.com',async tx=>{
  const machines=await tx`SELECT id FROM machines`;
  check(machines.length===1&&machines[0].id==='m','RLS limits the server role to the authenticated tenant');
  check((await tx`UPDATE machines SET name='wrong' WHERE id='n'`).count===0,'RLS prevents cross-tenant updates even without workspace predicates');
 });
 await fails(()=>asUser(sql,rootId,'root@example.com',tx=>tx.unsafe("INSERT INTO settings VALUES('b:live','{}')")),/row-level security/,'RLS rejects cross-tenant inserts');
 await fails(()=>asUser(sql,rootId,'root@example.com',tx=>tx`SELECT * FROM machines`,'authenticated'),/permission denied/,'browser authenticated role has no direct business-table access');
 const policies=await sql`SELECT tablename FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity`;
 check(policies.length===0,'all business tables have RLS enabled');
 await fails(()=>sql.unsafe("INSERT INTO machine_assignments VALUES('bad','n','mo','2026-01-01',NULL)"),/assignment_company/,'assignment trigger rejects another company');
 await sql.unsafe("INSERT INTO machine_assignments VALUES('ok','m','mo','2026-01-01',NULL)");
 check((await sql`SELECT revision FROM machines WHERE id='m'`)[0].revision===1,'assignment changes invalidate machine revisions');
 await sql.unsafe("UPDATE expenses SET status='approved' WHERE id='e'");
 await fails(()=>sql.unsafe("UPDATE expense_lines SET amount_cents=1 WHERE id='l'"),/approved_immutable/,'approved lines cannot be changed');
 await fails(()=>sql.unsafe("DELETE FROM expense_lines WHERE id='l'"),/approved_immutable/,'approved lines cannot be deleted');
 const payment=id=>asUser(sql,rootId,'root@example.com',tx=>tx.unsafe(
  "INSERT INTO payments(id,expense_id,date,amount_cents,method,created_at) VALUES($1,'e','2026-01-01',7000,'Transferencia','2026-01-01')",[id]));
 const payments=await Promise.allSettled([payment('p1'),payment('p2')]);
 check(payments.filter(p=>p.status==='fulfilled').length===1,'concurrent payments cannot overpay an expense');
 await fails(()=>sql.unsafe("UPDATE expenses SET status='void' WHERE id='e'"),/payment_exceeds/,'paid expenses cannot be voided');
 await fails(()=>sql.unsafe("UPDATE expenses SET status='draft' WHERE id='e'"),/invalid_transition/,'invalid lifecycle transitions are rejected');
 const insertLog=(id,status='accepted')=>sql.unsafe(`INSERT INTO usage_logs(id,workspace,machine_id,member_id,kind,mode,date,hours,client_created_at,received_at,status,payload)
  VALUES($1,'a:live','m','mo','usage','manual','2026-01-01',3,'2026-01-01','2026-01-01',$2,'{}')`,[id,status]);
 const usage=await Promise.allSettled([insertLog('u1'),insertLog('u2')]);
 check(usage.filter(r=>r.status==='fulfilled').length===1,'concurrent overlapping usage is serialized per machine');
 const accepted=(await sql`SELECT id FROM usage_logs WHERE status='accepted'`)[0].id;
 await fails(()=>sql.unsafe("UPDATE usage_logs SET hours=2 WHERE id=$1",[accepted]),/usage_immutable/,'accepted usage is immutable');
 await insertLog('review','review');
 await fails(()=>sql.unsafe("UPDATE usage_logs SET hours=9 WHERE id='review'"),/usage_immutable/,'review decisions cannot change original payload or hours');
 await fails(()=>sql.unsafe("UPDATE usage_logs SET status='accepted' WHERE id='review'"),/usage_overlap/,'review acceptance rechecks overlap');
 const rev=(await sql`SELECT revision FROM machines WHERE id='m'`)[0].revision;
 await sql`UPDATE machines SET name='Changed' WHERE id='m'`;
 const guard='INSERT INTO write_guards(id,valid) SELECT ?,revision=? FROM machines WHERE id=?';
 await fails(()=>sql.begin(async tx=>{
  await tx.unsafe(postgresSql(guard),postgresArgs(guard,['g',rev,'m']));
  await tx.unsafe("UPDATE machines SET hours=999 WHERE id='m'");
 }),/write_guards_valid/,'stale machine assertion rolls back the transaction');
 check((await sql`SELECT hours FROM machines WHERE id='m'`)[0].hours===0,'rollback preserves machine counter');
 await sql.unsafe(`INSERT INTO plans(id,workspace,machine_id,title,interval_days,interval_hours) VALUES('plan','a:live','m','Service',30,100);
  INSERT INTO maintenance(id,workspace,machine_id,plan_id,title,type,priority,status,checklist,created_at)
  VALUES('job','a:live','m','plan','Service','preventive','normal','scheduled','[{"id":"t","title":"Inspect","done":true}]','2026-01-01');
  UPDATE maintenance SET status='completed',completed_at='2026-01-31T02:00:00Z',completed_hours=50,completed_km=0 WHERE id='job';`);
 const cycle=(await sql`SELECT * FROM maintenance WHERE id<>'job'`)[0];
 check(cycle.due_date==='2026-03-01'&&cycle.due_hours===150&&!JSON.parse(cycle.checklist)[0].done,'recurrence preserves Bogota calendar dates, counters and reset checklist');
 await sql.unsafe("UPDATE maintenance SET notes='edited' WHERE id='job'");
 check((await sql`SELECT count(*) n FROM maintenance`)[0].n===2,'completed maintenance does not generate a second cycle');
 await sql.unsafe(`INSERT INTO files(id,workspace,entity_type,entity_id,name,mime,size,object_key,created_at)
  VALUES('photo','a:live','machine_photo','m','photo','image/png',50,'a:live/photo','2026-01-01'),
   ('wrong','a:live','machine_photo','n','photo','image/png',50,'a:live/wrong','2026-01-01');
  INSERT INTO machine_photos VALUES('m','photo');`);
 await fails(()=>sql.unsafe("UPDATE machine_photos SET file_id='wrong' WHERE machine_id='m'"),/invalid_machine_photo/,'primary photo must belong to the same machine');
 await sql.unsafe("INSERT INTO storage.objects(bucket_id,name) VALUES('terrack-private','a:live/photo')");
 const readPhoto=()=>asUser(sql,operatorId,'operator@example.com',tx=>tx`SELECT * FROM storage.objects`,'authenticated');
 check((await readPhoto()).length===1,'assigned operator can read private photos through Storage RLS');
 await sql.unsafe("UPDATE machine_assignments SET revoked_at='2026-02-01' WHERE id='ok'");
 check((await readPhoto()).length===0,'revoked operator cannot read private photo objects');
 await fails(()=>asUser(sql,operatorId,'operator@example.com',tx=>tx.unsafe("INSERT INTO storage.objects(bucket_id,name) VALUES('terrack-private','a:live/new')"),'authenticated'),/row-level security/,'operator cannot upload objects directly');
 check((await sql`SELECT public FROM storage.buckets WHERE id='terrack-private'`)[0].public===false,'storage bucket is private');
 console.log(`Completed ${checks} PostgreSQL checks.`);
}finally{await db.dispose();}
