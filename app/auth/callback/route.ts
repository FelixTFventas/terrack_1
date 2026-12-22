import {NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {safeNext} from '@/lib/auth-redirect';
import {requestOrigin} from '@/lib/request-origin';
export async function GET(req:Request){
 const url=new URL(req.url),code=url.searchParams.get('code'),origin=requestOrigin(req);
 try{
  if(code){const {error}=await (await createClient()).auth.exchangeCodeForSession(code);
   if(!error)return NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')),origin));}
 }catch{/* Do not put tokens or provider errors in redirects or logs. */}
 return NextResponse.redirect(new URL('/login?error=link',origin));
}
