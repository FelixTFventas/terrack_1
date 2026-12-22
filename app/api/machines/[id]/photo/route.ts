import {apiRoute} from '@/lib/database';
import {putObject,deleteObject,deleteAfterCommit} from '@/lib/storage';
import { z } from 'zod';
import { actor,permit,space,record,first,statement,database,auditStatement,safeOrigin,errorResponse,AppError,uid,now } from '@/lib/server';
import { MAX_PHOTO_BYTES,photoInfo } from '@/lib/machine-photo';
export const dynamic='force-dynamic';

type Photo={file_id:string;object_key:string};
async function currentPhoto(machineId:string) {
 return first<Photo>('SELECT p.file_id,f.object_key FROM machine_photos p JOIN files f ON f.id=p.file_id WHERE p.machine_id=?',machineId);
}
function photoGuard(machineId:string,expected:string|null) {
 const id=uid();
 return [
  statement('INSERT INTO write_guards(id,valid) VALUES(?,(SELECT file_id FROM machine_photos WHERE machine_id=?) IS ?)',id,machineId,expected),
  statement('DELETE FROM write_guards WHERE id=?',id),
 ];
}
async function cleanup(key:string|undefined) {
 if(!key)return;
  try{await deleteObject(key);}catch(e){console.error('Machine photo object cleanup failed',e);}
}
export const POST=apiRoute(async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 let uploadedKey:string|undefined;
 try{
  safeOrigin(req);const a=await actor();permit(a,'admin','maintenance');
  const {id}=await params;
  const form=await req.formData(),ws=await space(a,form.get('workspace'));
  await record('machines',id,ws);
  // Serialize replacements, including the first photo, on the parent machine.
  await statement('SELECT id FROM machines WHERE id=? FOR UPDATE',id).all();
  const expected=z.string().uuid().nullable().parse(form.get('expected_photo_id')||null);
  const photoId=z.string().uuid().parse(form.get('upload_id'));
  const file=form.get('file');
  if(!(file instanceof File)||!file.size)throw new AppError('Selecciona una foto de la máquina.');
  if(file.size>MAX_PHOTO_BYTES)throw new AppError('La foto debe pesar máximo 4 MB.');
  const bytes=await file.arrayBuffer();
  let mime:string;
  try{mime=photoInfo(new Uint8Array(bytes)).mime;}catch(e){throw new AppError((e as Error).message);}
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const key=`${ws}/machine-photos/${photoId}/${uid()}/${hash}`;
  const previous=await currentPhoto(id);
  if(previous?.file_id===photoId&&previous.object_key.endsWith('/'+hash))return Response.json({ok:true,id:photoId},{headers:{'Cache-Control':'no-store'}});
  if((previous?.file_id||null)!==expected)throw new AppError('La foto cambió en otra ventana. Actualiza la ficha antes de reemplazarla.',409);
  if(await first('SELECT id FROM files WHERE id=?',photoId))throw new AppError('El identificador de esta foto ya está en uso.',409);
  await putObject(key,bytes,mime);
  uploadedKey=key;
  try{
   await database().batch([
    ...photoGuard(id,expected),
    statement(`INSERT INTO files(id,workspace,entity_type,entity_id,name,mime,size,object_key,created_at)
     VALUES(?,?,'machine_photo',?,?,?,?,?,?)`,photoId,ws,id,file.name.slice(0,200)||'foto-maquina',mime,file.size,key,now()),
    statement('INSERT INTO machine_photos(machine_id,file_id) VALUES(?,?) ON CONFLICT(machine_id) DO UPDATE SET file_id=excluded.file_id',id,photoId),
    statement("DELETE FROM files WHERE id=? AND entity_type='machine_photo' AND NOT EXISTS(SELECT 1 FROM machine_photos WHERE file_id=files.id)",expected),
    auditStatement(a,ws,'save_machine_photo',id,JSON.stringify({photo_id:photoId,previous_photo_id:expected})),
   ]);
  }catch(e){
   const current=await currentPhoto(id);
   if(current?.file_id===photoId&&current.object_key.endsWith('/'+hash)){if(current.object_key!==uploadedKey)await cleanup(uploadedKey);uploadedKey=undefined;return Response.json({ok:true,id:photoId},{headers:{'Cache-Control':'no-store'}});}
   throw e;
  }
  uploadedKey=undefined;
  deleteAfterCommit(previous?.object_key);
  return Response.json({ok:true,id:photoId},{headers:{'Cache-Control':'no-store'}});
 }catch(e){await cleanup(uploadedKey);return errorResponse(e instanceof Error&&/valid=1|write_guards_valid/.test(e.message)?new AppError('La foto cambió en otra ventana. Actualiza la ficha antes de reemplazarla.',409):e);}
});
export const DELETE=apiRoute(async function DELETE(req:Request,{params}:{params:Promise<{id:string}>}){
 try{
  safeOrigin(req);const a=await actor();permit(a,'admin','maintenance');
  const {id}=await params;
  const body=z.object({workspace:z.enum(['live','demo']),expected_photo_id:z.string().uuid()}).parse(await req.json());
  const ws=await space(a,body.workspace);await record('machines',id,ws);
  await statement('SELECT id FROM machines WHERE id=? FOR UPDATE',id).all();
  const previous=await currentPhoto(id);
  if(!previous)return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
  if(previous.file_id!==body.expected_photo_id)throw new AppError('La foto cambió. Actualiza la ficha antes de retirarla.',409);
  await database().batch([
   ...photoGuard(id,body.expected_photo_id),
   statement('DELETE FROM machine_photos WHERE machine_id=?',id),
   statement("DELETE FROM files WHERE id=? AND entity_type='machine_photo'",previous.file_id),
   auditStatement(a,ws,'remove_machine_photo',id,JSON.stringify({photo_id:previous.file_id})),
  ]);
  deleteAfterCommit(previous.object_key);
  return Response.json({ok:true},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return errorResponse(e instanceof Error&&/valid=1|write_guards_valid/.test(e.message)?new AppError('La foto cambió en otra ventana. Actualiza la ficha antes de retirarla.',409):e);}
});
