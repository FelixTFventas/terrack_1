import {NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {requestOrigin} from '@/lib/request-origin';
export async function GET(req:Request){
 const url=new URL(req.url),hash=url.searchParams.get('token_hash'),type=url.searchParams.get('type'),origin=requestOrigin(req);
 try{
  if(hash&&(type==='email'||type==='signup'||type==='recovery')){
   const {error}=await (await createClient()).auth.verifyOtp({token_hash:hash,type});
   if(!error)return NextResponse.redirect(new URL(type==='recovery'?'/login?mode=update':'/',origin));
  }
 }catch{/* Tokens must never appear in error messages. */}
 return NextResponse.redirect(new URL('/login?error=link',origin));
}
