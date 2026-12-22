import 'server-only';
import {dbContext,afterRollback,afterCommit} from './database';
import {AppError} from './errors';
const bucket='terrack-private';
export async function putObject(key:string,bytes:ArrayBuffer,mime:string){
 const client=dbContext().supabase;
 const {error}=await client.storage.from(bucket).upload(key,bytes,{contentType:mime,upsert:false});
 if(error)throw new AppError('No se pudo subir el archivo. Revisa el bucket privado y sus permisos en Supabase.',503);
 // A storage upload is not part of the SQL transaction.
 afterRollback(async()=>{const {error}=await client.storage.from(bucket).remove([key]);if(error)throw error;});
}
export async function deleteObject(key:string){
 const client=dbContext().supabase;
 const {error}=await client.storage.from(bucket).remove([key]);
 if(error)throw error;
}
export function deleteAfterCommit(key:string|undefined){
 if(!key)return;
 const client=dbContext().supabase;
 afterCommit(async()=>{const {error}=await client.storage.from(bucket).remove([key]);if(error)throw error;});
}
export async function getObject(key:string){
 const {data,error}=await dbContext().supabase.storage.from(bucket).download(key);
 if(error||!data)throw new AppError('Archivo no disponible.',404);
 return data;
}
