import {z} from 'zod';
import {createClient as createAuthClient} from '@supabase/supabase-js';
import {apiRoute,statement} from '@/lib/database';
import {platformResult,requirePlatform} from '@/lib/platform-server';
import {safeOrigin,AppError} from '@/lib/server';
import {supabaseConfig} from '@/lib/supabase/config';
type Reservation={id:string;status:'reserved'|'sent'|'unconfirmed';dispatch:boolean;email?:string};
function recoveryUrl(){
 const value=process.env.SITE_URL||process.env.NEXT_PUBLIC_SITE_URL;
 if(!value)throw new AppError('Configura NEXT_PUBLIC_SITE_URL antes de enviar recuperaciones.',503);
 const url=new URL(value);
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||
  (url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))
  throw new AppError('La dirección pública configurada no es válida.',503);
 return url.origin+'/auth/recovery';
}
export async function POST(req:Request){
 let reservation:Reservation|undefined;
 let redirectTo='';
 const prepared=await apiRoute(async()=>{
  safeOrigin(req);await requirePlatform();redirectTo=recoveryUrl();
  const body=z.object({company_id:z.string().min(1).max(100),member_id:z.string().min(1).max(100),
   request_id:z.string().uuid(),reason:z.string().trim().min(10).max(1000)}).parse(await req.json());
  reservation=await platformResult<Reservation>('SELECT private.platform_reserve_recovery(?,?,?,?) result',
   body.company_id,body.member_id,body.request_id,body.reason);
  return Response.json({id:reservation.id,status:reservation.status});
 },{verifyClaims:true})();
 if(!prepared.ok||!reservation)return prepared;
 const request=reservation as Reservation;
 if(!request.dispatch||!request.email)return prepared;
 // The reservation and audit are committed BEFORE the external email side effect.
 // A separate implicit-flow client creates no PKCE verifier in the superadmin's
 // cookies. The recipient opens /auth/recovery using their own browser.
 let sent=false;
 try{
  const {url,key}=supabaseConfig();
  const auth=createAuthClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'}});
  const {error}=await auth.auth.resetPasswordForEmail(request.email,{redirectTo});
  sent=!error;
 }catch{/* Do not log email contents, tokens or recovery links. A timeout is ambiguous. */}
 return apiRoute(async()=>{
  await requirePlatform();
  await statement('SELECT private.platform_finish_recovery(?,?)',request.id,sent).all();
  return Response.json({id:request.id,status:sent?'sent':'unconfirmed',
   message:sent?'Supabase aceptó el envío al correo registrado.':'No se confirmó el envío. Revisa SMTP y los límites de correo; no reintentes de inmediato.'});
 },{verifyClaims:true})();
}
