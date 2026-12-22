import test from 'node:test';
import assert from 'node:assert/strict';
import {postgresSql,postgresArgs} from '../lib/postgres-sql.ts';
import {safeNext} from '../lib/auth-redirect.ts';
import {requestOrigin,sameOrigin} from '../lib/request-origin.ts';
test('Postgres placeholders preserve quoted literals and escaped quotes',()=>{
 assert.equal(postgresSql("SELECT '?' x,?, 'it''s?' y,?;"),"SELECT '?' x,$1, 'it''s?' y,$2");
});
test('SQLite ignore and alert replacement become explicit PostgreSQL conflict clauses',()=>{
 assert.equal(postgresSql('INSERT OR IGNORE INTO machines(id) VALUES(?)'),'INSERT INTO machines(id) VALUES($1) ON CONFLICT DO NOTHING');
 assert.equal(postgresSql('INSERT OR REPLACE INTO alert_states(id,read_at) VALUES(?,?)'),'INSERT INTO alert_states(id,read_at) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET read_at=excluded.read_at');
});
test('revision assertion locks the machine before evaluating the expected revision',()=>{
 const sql='INSERT INTO write_guards(id,valid) SELECT ?,revision=? FROM machines WHERE id=?';
 assert.match(postgresSql(sql),/FOR UPDATE/);
 assert.deepEqual(postgresArgs(sql,['guard',8,'machine']),['machine','guard',8]);
});
test('boolean assertions become integer assertions, including nullable photo IDs',()=>{
 assert.match(postgresSql("INSERT INTO write_guards(id,valid) SELECT ?,status='review' FROM usage_logs WHERE id=?"),/CASE WHEN status='review' THEN 1 ELSE 0 END/);
 assert.match(postgresSql('INSERT INTO write_guards(id,valid) VALUES(?,(SELECT file_id FROM machine_photos WHERE machine_id=?) IS ?)'),/IS NOT DISTINCT FROM \$3/);
});
test('scalar counter MAX becomes GREATEST without changing aggregate MAX',()=>{
 assert.equal(postgresSql('SELECT MAX(date) FROM readings'),'SELECT MAX(date) FROM readings');
 assert.match(postgresSql('UPDATE machines SET hours=MAX(hours,?),last_reading=MAX(COALESCE(last_reading,?),?) WHERE id=?'),/hours=GREATEST\(hours,\$1\)/);
});
test('authentication redirect cannot leave the current origin',()=>{
 for(const value of ['//evil.test','/\\evil.test','https://evil.test','/\r\nLocation:x'])assert.equal(safeNext(value),'/');
 assert.equal(safeNext('/login?mode=update'),'/login?mode=update');
});
test('same-origin checks use the browser-facing host behind Next, never forwarded-host input',()=>{
 const req=(origin,extra={})=>new Request('http://localhost:5173/api/action',{headers:{host:'127.0.0.1:5173',origin,...extra}});
 assert.equal(requestOrigin(req('http://127.0.0.1:5173')),'http://127.0.0.1:5173');
 assert.equal(sameOrigin(req('http://127.0.0.1:5173')),true);
 assert.equal(sameOrigin(req('https://evil.test',{'x-forwarded-host':'evil.test'})),false);
 assert.equal(sameOrigin(req('http://127.0.0.1:5173',{'sec-fetch-site':'cross-site'})),false);
 assert.equal(sameOrigin(req('null')),false);
 assert.equal(requestOrigin(new Request('http://localhost/auth/callback',{headers:{host:'terrack.vercel.app','x-forwarded-proto':'https'}})),'https://terrack.vercel.app');
});
