import {NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {safeOrigin,errorResponse} from '@/lib/server';
import {requestOrigin} from '@/lib/request-origin';
export async function POST(req:Request){
 try{
  safeOrigin(req);
  const {error}=await (await createClient()).auth.signOut();
  if(error)throw error;
  return NextResponse.redirect(new URL('/login',requestOrigin(req)),303);
 }catch(e){return errorResponse(e);}
}
