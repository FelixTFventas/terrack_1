import { env } from 'cloudflare:workers';
import { actor,permit,space,record,statement,database,auditStatement,uid,now,safeOrigin,errorResponse,AppError } from '@/lib/server';
import { validDate } from '@/lib/usage-domain';
export const dynamic='force-dynamic';
export async function POST(req:Request){
 try{
  safeOrigin(req);const a=await actor();permit(a,'admin','administration','maintenance');
  if(!env.BUCKET)throw new AppError('El almacenamiento de archivos no está disponible.',503);
  const form=await req.formData(),ws=await space(a,form.get('workspace'));
  const type=String(form.get('entity_type')),entity=String(form.get('entity_id'));
  const table=({expense:'expenses',machine:'machines',maintenance:'maintenance'} as const)[type as 'expense'|'machine'|'maintenance'];
  if(!table)throw new AppError('Tipo de documento no válido.');
  await record(table,entity,ws);
  const f=form.get('file');
  if(!(f instanceof File)||!f.size)throw new AppError('Selecciona un archivo.');
  if(f.size>10*1024*1024)throw new AppError('El archivo debe pesar máximo 10 MB.');
  const data=await f.arrayBuffer(),b=new Uint8Array(data);let mime='';
  if(b[0]===255&&b[1]===216&&b[2]===255)mime='image/jpeg';
  else if(b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)mime='image/png';
  else if(new TextDecoder().decode(b.slice(0,5))==='%PDF-')mime='application/pdf';
  else if(new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP')mime='image/webp';
  if(!mime)throw new AppError('Solo se admiten comprobantes e imágenes JPG, PNG o WEBP.');
  const expires=String(form.get('expires')||'');
  if(expires&&!validDate(expires))throw new AppError('La vigencia del documento es inválida.');
  const id=uid(),key=`${ws}/${id}`;
  await env.BUCKET.put(key,data,{httpMetadata:{contentType:mime}});
  try{
   await database().batch([
    statement('INSERT INTO files(id,workspace,entity_type,entity_id,name,mime,size,object_key,expires,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',id,ws,type,entity,f.name.slice(0,200),mime,f.size,key,expires||null,now()),
    auditStatement(a,ws,'upload_file',id,JSON.stringify({entity_type:type,entity_id:entity,name:f.name.slice(0,200)})),
   ]);
  }catch(e){await env.BUCKET.delete(key);throw e;}
  return Response.json({ok:true,id},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return errorResponse(e);}
}
