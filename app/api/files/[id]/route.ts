import { env } from 'cloudflare:workers';
import { actor,first,requireMachine,errorResponse,AppError } from '@/lib/server';
export const dynamic='force-dynamic';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const a=await actor(new URL(req.url).searchParams.get('company'));
  const {id}=await params;
  const f=await first<{workspace:string;object_key:string;name:string;mime:string;entity_type:string;entity_id:string}>(
   'SELECT f.* FROM files f JOIN company_spaces s ON s.id=f.workspace WHERE f.id=? AND s.company_id=?',id,a.companyId,
  );
  if(!f)throw new AppError('Archivo no encontrado.',404);
  if(a.role==='operator'){
    if(f.entity_type!=='machine'&&f.entity_type!=='machine_photo')throw new AppError('Acceso restringido.',403);
   await requireMachine(a,f.entity_id,f.workspace);
  }
  const obj=await env.BUCKET?.get(f.object_key);
  if(!obj)throw new AppError('Archivo no disponible.',404);
  return new Response(obj.body,{headers:{
   'Content-Type':f.mime,'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(f.name)}`,
   'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  }});
 }catch(e){return errorResponse(e);}
}
