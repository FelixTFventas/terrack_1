import {Miniflare,Log,LogLevel} from 'miniflare';
import fs from 'node:fs/promises';
import path from 'node:path';
export const gatewaySecret='test-only-gateway-secret-not-for-production-123456789';
export const rootIdentity={'oai-authenticated-user-id':'root-test','oai-authenticated-user-email':'root@example.com','x-terrafleet-gateway-secret':gatewaySecret};
export async function createWorker(){
 const root=path.resolve('dist/server');
 const files=(await fs.readdir(root,{recursive:true})).filter(f=>f.endsWith('.js')||f.endsWith('.mjs')).sort((a,b)=>a==='index.js'?-1:b==='index.js'?1:a.localeCompare(b));
 const mf=new Miniflare({
  modules:files.map(f=>({type:'ESModule',path:path.join(root,f)})),modulesRoot:root,
  compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],
  bindings:{AUTH_GATEWAY_SECRET:gatewaySecret},
  d1Databases:{DB:'test-terrack'},r2Buckets:{BUCKET:'test-terrack-files'},
  log:new Log(LogLevel.ERROR),
 });
 const db=await mf.getD1Database('DB');
 for(const name of (await fs.readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort()){
  for(const sql of (await fs.readFile('drizzle/'+name,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))
   await db.prepare(sql).run();
 }
 return {mf,db};
}
