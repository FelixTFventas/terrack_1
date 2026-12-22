import http from 'node:http';
import {spawn} from 'node:child_process';
import {createPostgres,asUser,freePort,rootId,userBId,operatorId,otherId,fieldId} from './postgres-fixture.mjs';
import {postgresSql,postgresArgs} from '../lib/postgres-sql.ts';
const now=new Date().toISOString();
export const users={
 root:{id:rootId,email:'root@example.com'},
 ownerB:{id:userBId,email:'owner-b@example.com'},
 operator:{id:operatorId,email:'operator@example.com'},
 other:{id:otherId,email:'other@example.com'},
 field:{id:fieldId,email:'field@example.com'},
};
for(const user of Object.values(users))Object.assign(user,{
 aud:'authenticated',role:'authenticated',email_confirmed_at:now,created_at:now,app_metadata:{provider:'email',providers:['email']},
 user_metadata:{full_name:user.email},identities:[],
});
function token(user){
 const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 return `${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:user.id,email:user.email,aud:'authenticated',role:'authenticated',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})}.local-test-token`;
}
const sessions=new Map();
function session(user){
 const access_token=token(user);
 sessions.set(access_token,user);
 return {access_token,refresh_token:'test-refresh-'+user.id,expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user};
}
const sessionByUser=new Map(Object.values(users).map(user=>[user.id,session(user)]));
export const cookieFor=user=>'sb-127-auth-token=base64-'+Buffer.from(JSON.stringify(sessionByUser.get(user.id))).toString('base64url');
export const rootIdentity={cookie:cookieFor(users.root)};
export const identityFor=user=>({cookie:cookieFor(user)});
export async function createApp(){
 const db=await createPostgres(),objects=new Map(),port=await freePort();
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
   if(url.pathname==='/auth/v1/recover')return json(200,{});
   if(url.pathname==='/auth/v1/verify'){
    const body=JSON.parse(bytes);
    if(body.token_hash==='fixture-confirm')return json(200,sessionByUser.get(users.root.id));
    return json(400,{message:'expired token'});
   }
   if(!user)return json(401,{msg:'Invalid token'});
   if(url.pathname==='/auth/v1/user')return json(200,user);
   if(url.pathname==='/auth/v1/logout')return json(204,{});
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
 await new Promise((resolve,reject)=>{auth.once('error',reject);auth.listen(54321,'127.0.0.1',resolve);});
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{
  cwd:process.cwd(),env:{...process.env,TERRACK_TEST_BUILD:'1',DATABASE_URL:db.url,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_test',NEXT_PUBLIC_SITE_URL:origin},stdio:['ignore','pipe','pipe'],
 });
 let output='',readyResolve,readyReject;
 const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});
 const timer=setTimeout(()=>readyReject(new Error('Next.js did not start: '+output)),60000);
 const capture=chunk=>{output+=chunk;if(output.includes('Ready in'))readyResolve();};
 child.stdout.on('data',capture);child.stderr.on('data',capture);
 child.once('exit',code=>readyReject(new Error('Next.js exited '+code+': '+output)));
 const dispose=async()=>{
  child.kill();await new Promise(resolve=>child.exitCode!==null?resolve():child.once('exit',resolve));
  auth.closeAllConnections();await new Promise(resolve=>auth.close(resolve));await db.dispose();
 };
 try{await ready;}catch(e){await dispose();throw e;}finally{clearTimeout(timer);}
 function prepare(query,args=[]){
  return {bind:(...values)=>prepare(query,values),
   first:async()=>((await db.sql.unsafe(postgresSql(query),postgresArgs(query,args)))[0]||null),
   all:async()=>({results:await db.sql.unsafe(postgresSql(query),postgresArgs(query,args))}),
   run:async()=>db.sql.unsafe(postgresSql(query),postgresArgs(query,args)),query,args};
 }
 return {origin,objects,users,cookieFor,identityFor,db:{...db,prepare,batch:queries=>db.sql.begin(async tx=>{
  for(const {query,args} of queries)await tx.unsafe(postgresSql(query),postgresArgs(query,args));
 })},
  mf:{dispatchFetch:(url,init={})=>fetch(origin+new URL(url).pathname+new URL(url).search,init),dispose},
  logs:()=>output,
 };
}
