import http from 'node:http';
import {spawn} from 'node:child_process';
import {createPostgres,asUser,freePort,rootId,userBId,operatorId,otherId,fieldId,platformId} from './postgres-fixture.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {postgresSql,postgresArgs} from '../lib/postgres-sql.ts';
const now=new Date().toISOString();
export const users={
 root:{id:rootId,email:'root@example.com'},
 ownerB:{id:userBId,email:'owner-b@example.com'},
 operator:{id:operatorId,email:'operator@example.com'},
 other:{id:otherId,email:'other@example.com'},
 field:{id:fieldId,email:'field@example.com'},
 platform:{id:platformId,email:'platform@example.com'},
};
for(const user of Object.values(users))Object.assign(user,{
 aud:'authenticated',role:'authenticated',email_confirmed_at:now,created_at:now,app_metadata:{provider:'email',providers:['email']},
 user_metadata:{full_name:user.email},identities:[],
});
function token(user,level='aal1',verifiedAt=Math.floor(Date.now()/1000)){
 const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 return `${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:user.id,email:user.email,aud:'authenticated',role:'authenticated',aal:level,
  amr:[{method:'password',timestamp:verifiedAt},...(level==='aal2'?[{method:'totp',timestamp:verifiedAt}]:[])],
  iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})}.local-test-token`;
}
const sessions=new Map();
function session(user,level='aal1',verifiedAt){
 const access_token=token(user,level,verifiedAt);
 sessions.set(access_token,user);
 return {access_token,refresh_token:'test-refresh-'+user.id,expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user};
}
const sessionByUser=new Map(Object.values(users).map(user=>[user.id,session(user)]));
export const cookieFor=user=>'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify(sessionByUser.get(user.id))).toString('base64url');
export const rootIdentity={cookie:cookieFor(users.root)};
export const identityFor=user=>({cookie:cookieFor(user)});
export async function createApp(){
 const db=await createPostgres(),objects=new Map(),port=await freePort();
 const recoveries=[];
 let failRecovery=false;
 for(const user of Object.values(users)){
  user.factors=[];
  await db.sql.unsafe('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())',[user.id,user.email]);
 }
 const bootstrap=await readFile(new URL('../supabase/bootstrap-superadmin.sql',import.meta.url),'utf8');
 await db.sql.begin(tx=>tx.unsafe(bootstrap.replace(/^BEGIN;\r?$/m,'').replace(/^COMMIT;\r?$/m,'')));
 const origin=`http://127.0.0.1:${port}`;
 const auth=http.createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin||origin);
  res.setHeader('Access-Control-Allow-Headers','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,DELETE,OPTIONS');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const bytes=Buffer.concat(chunks),url=new URL(req.url,'http://127.0.0.1:54321');
  const user=sessions.get((req.headers.authorization||'').replace(/^Bearer /,''));
  const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  try{
   if(url.pathname==='/auth/v1/token'){
    const body=JSON.parse(bytes);
    if(url.searchParams.get('grant_type')==='pkce'&&body.auth_code==='fixture-auth-code')return json(200,sessionByUser.get(users.root.id));
    const found=Object.values(users).find(u=>u.email===body.email);
    if(found&&body.password==='test-password-123')return json(200,sessionByUser.get(found.id));
    return json(400,{error:'invalid_grant',error_description:'Invalid login credentials'});
   }
   if(url.pathname==='/auth/v1/signup')return json(200,{user:users.root,session:null});
   if(url.pathname==='/auth/v1/recover'){
    const payload=JSON.parse(bytes);
    recoveries.push({...payload,redirectTo:url.searchParams.get('redirect_to')});
    return failRecovery?json(429,{message:'Local test mail limit'}):json(200,{});
   }
   if(url.pathname==='/auth/v1/verify'){
    const body=JSON.parse(bytes);
    if(body.token_hash==='fixture-confirm')return json(200,sessionByUser.get(users.root.id));
    return json(400,{message:'expired token'});
   }
   if(!user)return json(401,{msg:'Invalid token'});
   if(url.pathname==='/auth/v1/user'){
    if(req.method==='PUT'){return json(200,user);}
    return json(200,user);
   }
   if(url.pathname==='/auth/v1/logout')return json(204,{});
   if(url.pathname==='/auth/v1/factors'&&req.method==='POST'){
    const id=randomUUID(),factor={id,factor_type:'totp',friendly_name:'Terrack · Plataforma',status:'unverified',created_at:now,updated_at:now};
    user.factors.push(factor);
    await db.sql.unsafe("INSERT INTO auth.mfa_factors(id,user_id,factor_type,status) VALUES($1,$2,'totp','unverified')",[id,user.id]);
    return json(200,{id,type:'totp',totp:{secret:'TEST-ONLY-NOT-A-REAL-SECRET',qr_code:'<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><rect width="220" height="220" fill="#fff"/><text x="20" y="110">TEST ONLY</text></svg>',uri:'otpauth://totp/test-only'}});
   }
   const challenge=url.pathname.match(/^\/auth\/v1\/factors\/([^/]+)\/(challenge|verify)$/);
   if(challenge){
    const factor=user.factors.find(f=>f.id===challenge[1]);
    if(!factor)return json(404,{message:'unknown factor'});
    if(challenge[2]==='challenge')return json(200,{id:randomUUID(),expires_at:Math.floor(Date.now()/1000)+60});
    const body=JSON.parse(bytes);
    if(body.code!=='123456')return json(400,{message:'Invalid test code'});
    factor.status='verified';
    await db.sql.unsafe("UPDATE auth.mfa_factors SET status='verified' WHERE id=$1",[factor.id]);
    const value=session(user,'aal2');sessionByUser.set(user.id,value);return json(200,value);
   }
   const factorDelete=url.pathname.match(/^\/auth\/v1\/factors\/([^/]+)$/);
   if(factorDelete&&req.method==='DELETE'){
    user.factors=user.factors.filter(f=>f.id!==factorDelete[1]);
    await db.sql.unsafe('DELETE FROM auth.mfa_factors WHERE id=$1 AND user_id=$2',[factorDelete[1],user.id]);
    return json(200,{id:factorDelete[1]});
   }
   const match=url.pathname.match(/^\/storage\/v1\/object\/(?:authenticated\/)?terrack-private\/(.+)$/);
   if(match){
    const key=decodeURIComponent(match[1]);
    if(req.method==='POST'){
     await asUser(db.sql,user.id,user.email,tx=>tx.unsafe("INSERT INTO storage.objects(bucket_id,name) VALUES('terrack-private',$1)",[key]),'authenticated');
     // supabase-js sends a raw ArrayBuffer for uploads in these routes.
     objects.set(key,{body:bytes,mime:req.headers['content-type']});
     return json(200,{Key:'terrack-private/'+key});
    }
    if(req.method==='GET'){
     const allowed=await asUser(db.sql,user.id,user.email,tx=>tx.unsafe('SELECT name FROM storage.objects WHERE name=$1',[key]),'authenticated');
     const obj=objects.get(key);
     if(!allowed.length||!obj)return json(404,{message:'not found'});
     res.writeHead(200,{'Content-Type':obj.mime});res.end(obj.body);return;
    }
   }
   if(url.pathname==='/storage/v1/object/terrack-private'&&req.method==='DELETE'){
    const {prefixes}=JSON.parse(bytes);
    for(const key of prefixes){
     const deleted=await asUser(db.sql,user.id,user.email,tx=>tx.unsafe('DELETE FROM storage.objects WHERE name=$1 RETURNING name',[key]),'authenticated');
     if(deleted.length)objects.delete(key);
    }
    return json(200,[]);
   }
   json(404,{message:'Test endpoint not implemented'});
  }catch(e){json(403,{message:e.message});}
 });
 try{await new Promise((resolve,reject)=>{auth.once('error',reject);auth.listen(54321,'127.0.0.1',resolve);});}
 catch(e){await db.dispose();throw e;}
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{
  cwd:process.cwd(),env:{...process.env,TERRACK_TEST_BUILD:'1',DATABASE_URL:db.url,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_test',NEXT_PUBLIC_SITE_URL:origin,SITE_URL:origin},stdio:['ignore','pipe','pipe'],
 });
 let output='',readyResolve,readyReject;
 const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});
 const timer=setTimeout(()=>readyReject(new Error('Next.js did not start: '+output)),60000);
 const capture=chunk=>{output+=chunk;if(output.includes('Ready in'))readyResolve();};
 child.stdout.on('data',capture);child.stderr.on('data',capture);
 child.once('exit',code=>readyReject(new Error('Next.js exited '+code+': '+output)));
 const dispose=async()=>{
  child.kill();await new Promise(resolve=>child.exitCode!==null||child.signalCode!==null?resolve():child.once('exit',resolve));
  auth.closeAllConnections();await new Promise(resolve=>auth.close(resolve));await db.dispose();
 };
 try{await ready;}catch(e){await dispose();throw e;}finally{clearTimeout(timer);}
 function prepare(query,args=[]){
  return {bind:(...values)=>prepare(query,values),
   first:async()=>((await db.sql.unsafe(postgresSql(query),postgresArgs(query,args)))[0]||null),
   all:async()=>({results:await db.sql.unsafe(postgresSql(query),postgresArgs(query,args))}),
   run:async()=>db.sql.unsafe(postgresSql(query),postgresArgs(query,args)),query,args};
 }
 return {origin,objects,users,cookieFor,identityFor,recoveries,setMailFailure(value){failRecovery=value;},
  async mfaIdentity(user,age=0){
   let factor=user.factors.find(f=>f.status==='verified');
   if(!factor){factor={id:randomUUID(),factor_type:'totp',status:'verified',friendly_name:'Test authenticator'};user.factors.push(factor);
    await db.sql.unsafe("INSERT INTO auth.mfa_factors VALUES($1,$2,'totp','verified')",[factor.id,user.id]);}
   const value=session(user,'aal2',Math.floor(Date.now()/1000)-age);sessionByUser.set(user.id,value);
   return identityFor(user);
  },
  db:{...db,prepare,batch:queries=>db.sql.begin(async tx=>{
  for(const {query,args} of queries)await tx.unsafe(postgresSql(query),postgresArgs(query,args));
 })},
  mf:{dispatchFetch:(url,init={})=>fetch(origin+new URL(url).pathname+new URL(url).search,init),dispose},
  logs:()=>output,
 };
}
