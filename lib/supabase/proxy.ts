import {createServerClient} from '@supabase/ssr';
import {NextResponse,type NextRequest} from 'next/server';
import {supabaseConfig} from './config';
export async function updateSession(request:NextRequest){
 let config:ReturnType<typeof supabaseConfig>;
 try{config=supabaseConfig();}catch{return NextResponse.next();}
 let response=NextResponse.next({request});
 const supabase=createServerClient(config.url,config.key,{
  cookies:{
   getAll(){return request.cookies.getAll();},
   setAll(values,cacheHeaders){
    for(const {name,value} of values)request.cookies.set(name,value);
    response=NextResponse.next({request});
    for(const {name,value,options} of values)response.cookies.set(name,value,options);
    for(const [name,value] of Object.entries(cacheHeaders||{}))response.headers.set(name,value);
   },
  },
 });
 // Verify through Auth; never authorize using a client-supplied identity header.
 await supabase.auth.getUser();
 response.headers.set('Cache-Control','private, no-store');
 return response;
}
