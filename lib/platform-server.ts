import 'server-only';
import {dbContext,statement} from './database';
import {AppError,isPlatformAdmin,first} from './server';
export async function requirePlatform(){
 if(!await isPlatformAdmin())throw new AppError('Tu cuenta no tiene permisos de plataforma.',403);
 await statement('SELECT private.platform_require()').all();
}
export async function platformResult<T>(query:string,...args:unknown[]):Promise<T>{
 const row=await first<{result:T}>(query,...args);
 if(!row)throw new AppError('El servicio de plataforma no está disponible.',503);
 return row.result;
}
export function platformSession(){return {user:dbContext().user,assurance:dbContext().assurance};}
