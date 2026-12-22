import 'server-only';
import {AsyncLocalStorage} from 'node:async_hooks';
import postgres from 'postgres';
import {createClient} from '@/lib/supabase/server';
import {AppError} from './errors';
import {postgresSql,postgresArgs} from './postgres-sql';
import {platformAssurance} from './platform-assurance';

export type Identity={userId:string;email:string;displayName:string;fullName:string|null};
type Connection={unsafe:(query:string,args?:never[])=>Promise<unknown[]>;savepoint:<T>(run:(sql:Connection)=>Promise<T>)=>Promise<T>};
type Context={sql:Connection;user:Identity;supabase:Awaited<ReturnType<typeof createClient>>;assurance:ReturnType<typeof platformAssurance>|null;commit:(()=>Promise<void>)[];rollback:(()=>Promise<void>)[]};
const context=new AsyncLocalStorage<Context>();
let pool:ReturnType<typeof postgres>|undefined;
function connectionPool(){
 if(pool)return pool;
 const url=process.env.DATABASE_URL;
 if(!url||url.includes('YOUR_'))throw new AppError('Configura DATABASE_URL con la conexión Transaction pooler de Supabase.',503);
 const host=new URL(url).hostname;
 pool=postgres(url,{prepare:false,max:3,idle_timeout:20,connect_timeout:15,
  ssl:['localhost','127.0.0.1','::1'].includes(host)?false:'require',
  types:{bigint:{to:20,from:[20],serialize:String,parse:(v:string)=>{
   const n=Number(v);if(!Number.isSafeInteger(n))throw new Error('El importe excede la precisión permitida.');return n;
  }}},
 });
 return pool;
}
export function dbContext(){
 const value=context.getStore();
 if(!value)throw new Error('Database access requires an authenticated request transaction.');
 return value;
}
export async function authenticatedIdentity(verifyClaims=false){
 const supabase=await createClient();
 const {data,error}=await supabase.auth.getUser();
 const user=data.user;
 if(error||!user?.email)throw new AppError('Inicia sesión para acceder a tu operación.',401);
 if(!user.email_confirmed_at)throw new AppError('Confirma tu correo antes de acceder a la empresa.',403);
 const name=typeof user.user_metadata?.full_name==='string'?user.user_metadata.full_name:user.email;
 let assurance:ReturnType<typeof platformAssurance>|null=null;
 if(verifyClaims){
  const {data:verified,error:claimsError}=await supabase.auth.getClaims();
  if(claimsError||!verified?.claims||verified.claims.sub!==user.id)throw new AppError('No fue posible verificar la sesión.',401);
  const hasTotp=user.factors?.some(f=>f.factor_type==='totp'&&f.status==='verified')||false;
  assurance=platformAssurance(verified.claims,hasTotp);
 }
 return {supabase,assurance,user:{userId:user.id,email:user.email.toLowerCase(),displayName:name,fullName:name} satisfies Identity};
}
class RollbackResponse extends Error{constructor(public response:Response){super('Rollback response');}}
export function afterCommit(run:()=>Promise<void>){dbContext().commit.push(run);}
export function afterRollback(run:()=>Promise<void>){dbContext().rollback.push(run);}
async function effects(callbacks:(()=>Promise<void>)[]){
 for(const callback of callbacks)try{await callback();}catch(e){console.error('Storage cleanup requires retry:',e instanceof Error?e.message:'unknown');}
}
export function apiRoute<A extends unknown[]>(handler:(...args:A)=>Promise<Response>,options:{verifyClaims?:boolean}={}){
  return async(...args:A):Promise<Response>=>{
   const commit:(()=>Promise<void>)[]=[],rollback:(()=>Promise<void>)[]=[];
   try{
    const identity=await authenticatedIdentity(options.verifyClaims);
    const response=await connectionPool().begin(async sql=>{
    await sql.unsafe("SELECT set_config('request.jwt.claims',$1,true)",[JSON.stringify({
     sub:identity.user.userId,email:identity.user.email,role:'authenticated',
     aal:identity.assurance?.level||'aal1',mfa_verified_at:identity.assurance?.verifiedAt||0,
    })]);
    await sql.unsafe('SET LOCAL ROLE terrack_app');
     const response=await context.run({sql:sql as unknown as Connection,...identity,commit,rollback},()=>handler(...args));
    if(response.status>=400)throw new RollbackResponse(response);
    response.headers.set('Cache-Control','private, no-store');
    return response;
    }) as Response;
    await effects(commit);
    return response;
   }catch(e){
    await effects(rollback);
   if(e instanceof RollbackResponse)return e.response;
   const {errorResponse}=await import('./server');
   return errorResponse(e);
  }
 };
}
export class PreparedStatement {
 constructor(public query:string,public args:unknown[]){}
 async all<T=Record<string,unknown>>(){return {results:await this.execute() as T[]};}
 async first<T=Record<string,unknown>>(){return (await this.execute())[0] as T|undefined||null;}
 async run(){return this.execute();}
 private execute(){
  return dbContext().sql.unsafe(postgresSql(this.query),postgresArgs(this.query,this.args) as never[]);
 }
}
export function statement(sql:string,...args:unknown[]){return new PreparedStatement(sql,args);}
export function database(){
 return {batch:async(queries:PreparedStatement[])=>{
  const parent=dbContext();
  return parent.sql.savepoint(async sql=>context.run({...parent,sql},async()=>{
   const result=[];for(const query of queries)result.push(await query.run());return result;
  }));
 }};
}
