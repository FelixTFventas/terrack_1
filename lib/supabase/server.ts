import 'server-only';
import {createServerClient} from '@supabase/ssr';
import {cookies} from 'next/headers';
import {supabaseConfig} from './config';
import {AppError} from '@/lib/errors';
export async function createClient(){
 let config:ReturnType<typeof supabaseConfig>;
 try{config=supabaseConfig();}catch(e){throw new AppError((e as Error).message,503);}
 const store=await cookies();
 return createServerClient(config.url,config.key,{
  cookies:{
   getAll(){return store.getAll();},
   setAll(values){
    try{for(const {name,value,options} of values)store.set(name,value,options);}
    catch{/* A read-only Server Component relies on proxy.ts for refresh. */}
   },
  },
 });
}
