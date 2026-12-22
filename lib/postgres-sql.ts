/** Translate only our fixed, server-authored parameterized statements. No SQL endpoint is exposed. */
export function postgresSql(input:string):string {
 let sql=input.trim().replace(/;$/,'');
 const ignore=/^INSERT OR IGNORE INTO /i.test(sql);
 const replace=/^INSERT OR REPLACE INTO alert_states/i.test(sql);
 sql=sql.replace(/^INSERT OR (?:IGNORE|REPLACE) INTO /i,'INSERT INTO ');
 // These two calls have multiple arguments and are scalar, not aggregate MAX.
 sql=sql.replace(/MAX\(COALESCE\(last_reading,\?\),\?\)/g,'GREATEST(COALESCE(last_reading,?),?)')
  .replace(/MAX\(hours,\?\)/g,'GREATEST(hours,?)');
 if(ignore)sql+=' ON CONFLICT DO NOTHING';
 if(replace)sql+=' ON CONFLICT(id) DO UPDATE SET read_at=excluded.read_at';
 // Serialize assertions before reading the version, rather than relying on a
 // SQLite-style database-wide writer lock.
 if(sql.startsWith('INSERT INTO write_guards(id,valid) SELECT ?,revision=? FROM machines WHERE id=?'))
  sql='WITH locked AS (SELECT revision FROM machines WHERE id=? FOR UPDATE) INSERT INTO write_guards(id,valid) SELECT ?,CASE WHEN revision=? THEN 1 ELSE 0 END FROM locked';
 else if(sql.startsWith("INSERT INTO write_guards(id,valid) SELECT ?,status='review' FROM usage_logs WHERE id=?"))
  sql="INSERT INTO write_guards(id,valid) SELECT ?,CASE WHEN status='review' THEN 1 ELSE 0 END FROM usage_logs WHERE id=?";
 // A photo assertion compares nullable strings; PostgreSQL uses DISTINCT FROM.
 sql=sql.replace(/\(SELECT file_id FROM machine_photos WHERE machine_id=\?\) IS \?/g,
  'CASE WHEN (SELECT file_id FROM machine_photos WHERE machine_id=?) IS NOT DISTINCT FROM ? THEN 1 ELSE 0 END');
 let index=0,quoted=false,out='';
 for(let i=0;i<sql.length;i++){
  const ch=sql[i];
  if(ch==="'"){
   out+=ch;
   if(quoted&&sql[i+1]==="'"){out+=sql[++i];continue;}
   quoted=!quoted;
  }else out+=ch==='?'&&!quoted?'$'+(++index):ch;
 }
 return out;
}
export function postgresArgs(sql:string,args:unknown[]) {
 return sql.startsWith('INSERT INTO write_guards(id,valid) SELECT ?,revision=? FROM machines WHERE id=?')
  ?[args[2],args[0],args[1]]:args;
}
